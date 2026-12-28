import { IMAGE_BYTES, IMAGE_LIMIT, IMAGE_SIDE } from "./image.ts";
import { asObject, assertValid } from "./input.ts";

/** R2 charges for more than its free 10 GB instead of refusing it, and other projects in the account can use some. */
const ALL_IMAGES_BYTES = 5 * 1024 ** 3;

export type NewImage = { id: string; type: string; width: number; height: number; file: ArrayBuffer };

/** Reads files as a form sends them, with a list of their sizes in the same order. */
export async function parseImages(files: unknown[], sizes: unknown): Promise<NewImage[]> {
  if (files.length < 1 || files.length > IMAGE_LIMIT) assertValid([`send 1 to ${IMAGE_LIMIT} images`]);
  if (!Array.isArray(sizes) || sizes.length !== files.length) assertValid(["sizes must have one entry for each image"]);
  return Promise.all(files.map((file, index) => parseImage(file, (sizes as unknown[])[index])));
}

async function parseImage(input: unknown, size: unknown): Promise<NewImage> {
  const { width, height } = asObject(size);
  const isFile = input instanceof Blob;
  assertValid([
    ...(isFile && input.size <= IMAGE_BYTES ? [] : [`an image must be a file of at most ${IMAGE_BYTES / 1024} KB`]),
    ...(isSide(width) && isSide(height) ? [] : [`the sides of an image must be 1 to ${IMAGE_SIDE} pixels`]),
  ]);
  const file = await (input as Blob).arrayBuffer();
  const type = typeOf(new Uint8Array(file));
  if (!type) assertValid(["an image must be a WebP or a JPEG"]);
  return { id: crypto.randomUUID(), type: type!, width: width as number, height: height as number, file };
}

function isSide(value: unknown): boolean {
  return Number.isInteger(value) && (value as number) >= 1 && (value as number) <= IMAGE_SIDE;
}

/** Looks at how the file starts, because the type that a request names can be wrong. */
function typeOf(bytes: Uint8Array): string | null {
  const text = (from: number, to: number) => String.fromCharCode(...bytes.subarray(from, to));
  if (text(0, 4) === "RIFF" && text(8, 12) === "WEBP") return "image/webp";
  return text(0, 3) === "\xff\xd8\xff" ? "image/jpeg" : null;
}

export async function hasRoomFor(db: D1Database, images: NewImage[], limit = ALL_IMAGES_BYTES): Promise<boolean> {
  const stored = await db.prepare("SELECT COALESCE(SUM(bytes), 0) AS bytes FROM images").first<number>("bytes");
  return images.reduce((sum, { file }) => sum + file.byteLength, stored!) <= limit;
}

/** Stores all of the files, or none. */
export async function storeImages(bucket: R2Bucket, images: NewImage[]): Promise<void> {
  const results = await Promise.allSettled(
    images.map(({ id, type, file }) => bucket.put(id, file, { httpMetadata: { contentType: type } })),
  );
  const failed = results.find((result) => result.status === "rejected");
  if (!failed) return;
  await dropImages(bucket, images);
  throw failed.reason;
}

export async function dropImages(bucket: R2Bucket, images: { id: string }[]): Promise<void> {
  if (images.length > 0) await bucket.delete(images.map(({ id }) => id));
}

/** Belongs in the batch that inserts the message, right after it. */
export function attachImages(db: D1Database, images: NewImage[]): D1PreparedStatement[] {
  return images.map(({ id, width, height, file }, place) =>
    db
      .prepare(
        `INSERT INTO images (id, message_id, place, width, height, bytes)
        SELECT ?1, MAX(id), ?2, ?3, ?4, ?5 FROM messages`,
      )
      .bind(id, place, width, height, file.byteLength),
  );
}

export async function readImage(bucket: R2Bucket, id: string): Promise<{ type: string; file: R2ObjectBody } | null> {
  const file = await bucket.get(id);
  return file && { type: file.httpMetadata!.contentType!, file };
}
