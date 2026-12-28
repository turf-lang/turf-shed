import { IMAGE_BYTES, IMAGE_LIMIT, IMAGE_SIDE } from "../../src/image.ts";

/** What a member can choose. An iPhone turns its own format into a JPEG when that one is not listed. */
export const IMAGE_TYPES = "image/jpeg,image/png,image/webp";

const QUALITIES = [0.85, 0.7, 0.5];
const SIDES = [IMAGE_SIDE, 1_400, 1_000];

/** An image as it is sent. */
export type SmallImage = { file: Blob; width: number; height: number };

/** An image that waits in a message box. Nothing of it leaves the browser before the message is sent. */
export type WaitingImage = {
  id: string;
  name: string;
  /** Shows it on this page only. */
  source: string;
  isReady: boolean;
  small: Promise<SmallImage>;
};

/** Why this file cannot be added, or null when it might be an image. */
export function refusalOf({ name, type }: { name: string; type: string }): string | null {
  if (type === "image/gif") return `${name} is a GIF, and Shed can’t take those yet.`;
  return type.startsWith("image/") ? null : `${name} isn’t an image.`;
}

export const TOO_MANY = `A message holds at most ${IMAGE_LIMIT} images.`;

/** The size within `side`, with the same shape. A smaller image stays as it is. */
export function fitWithin({ width, height }: { width: number; height: number }, side: number) {
  const scale = Math.min(1, side / Math.max(width, height));
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** Draws the image again, smaller. That also drops what a camera adds, such as the place. */
export async function shrinkImage(file: Blob): Promise<SmallImage> {
  const photo = await createImageBitmap(file);
  try {
    for (const side of SIDES) {
      const size = fitWithin(photo, side);
      const canvas = document.createElement("canvas");
      Object.assign(canvas, size);
      const context = canvas.getContext("2d")!;
      context.imageSmoothingQuality = "high";
      context.drawImage(photo, 0, 0, size.width, size.height);
      for (const quality of QUALITIES) {
        const small = await encode(canvas, quality);
        if (small.size <= IMAGE_BYTES) return { file: small, ...size };
      }
    }
  } finally {
    photo.close();
  }
  throw new Error("The image does not get small enough");
}

async function encode(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  const webp = await toBlob(canvas, "image/webp", quality);
  // A browser that cannot make a WebP answers with a PNG.
  if (webp.type === "image/webp") return webp;
  const context = canvas.getContext("2d")!;
  // A JPEG has no transparent parts, and would show them in black.
  context.globalCompositeOperation = "destination-over";
  context.fillStyle = "#fff";
  context.fillRect(0, 0, canvas.width, canvas.height);
  return toBlob(canvas, "image/jpeg", quality);
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("The image could not be drawn"))), type, quality),
  );
}
