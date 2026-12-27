import { InputError } from "./input.ts";
import { PICTURE_BYTES } from "./person.ts";

/** Replaces the member's picture, and returns its id. Each picture has its own, because browsers keep what they loaded. */
export async function savePicture(db: D1Database, memberId: string, jpeg: ArrayBuffer): Promise<string> {
  if (jpeg.byteLength > PICTURE_BYTES) throw new InputError([`a picture must be at most ${PICTURE_BYTES / 1024} KB`]);
  if (!isJpeg(new Uint8Array(jpeg))) throw new InputError(["a picture must be a JPEG"]);
  const id = crypto.randomUUID();
  await db
    .prepare(
      `INSERT INTO pictures (id, member_id, jpeg) VALUES (?1, ?2, ?3)
      ON CONFLICT (member_id) DO UPDATE SET id = excluded.id, jpeg = excluded.jpeg`,
    )
    .bind(id, memberId, jpeg)
    .run();
  return id;
}

export async function removePicture(db: D1Database, memberId: string): Promise<void> {
  await db.prepare("DELETE FROM pictures WHERE member_id = ?1").bind(memberId).run();
}

export async function readPicture(db: D1Database, id: string): Promise<Uint8Array<ArrayBuffer> | null> {
  const row = await db.prepare("SELECT jpeg FROM pictures WHERE id = ?1").bind(id).first<{ jpeg: number[] }>();
  return row && new Uint8Array(row.jpeg);
}

/** Looks at how the file starts and ends, because the type that a request names can be wrong. */
function isJpeg(bytes: Uint8Array): boolean {
  return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff && bytes.at(-2) === 0xff && bytes.at(-1) === 0xd9;
}
