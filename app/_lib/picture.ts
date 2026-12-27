import { PICTURE_BYTES } from "../../src/person.ts";
import { CLOSEST, type Placement, sideOf } from "./placing.ts";

const SIDE = 256;
/** What a member can choose. An iPhone turns its own format into a JPEG when that one is not listed. */
export const PICTURE_TYPES = "image/jpeg,image/png,image/webp,image/gif";

/** Opens a file at the size that the closest zoom needs, so that a large photo is not slow to drag. */
export async function openPicture(file: File): Promise<HTMLCanvasElement> {
  const photo = await createImageBitmap(file);
  const scale = Math.min(1, (SIDE * CLOSEST) / Math.min(photo.width, photo.height));
  const picture = document.createElement("canvas");
  picture.width = Math.round(photo.width * scale);
  picture.height = Math.round(photo.height * scale);
  const context = picture.getContext("2d")!;
  // A JPEG has no transparent parts, and would show them in black.
  context.fillStyle = "#fff";
  context.fillRect(0, 0, picture.width, picture.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(photo, 0, 0, picture.width, picture.height);
  photo.close();
  return picture;
}

export function cutPicture(picture: HTMLCanvasElement, { x, y, zoom }: Placement): HTMLCanvasElement {
  const side = sideOf(picture, zoom);
  const part = document.createElement("canvas");
  part.width = SIDE;
  part.height = SIDE;
  const context = part.getContext("2d")!;
  context.imageSmoothingQuality = "high";
  context.drawImage(picture, x - side / 2, y - side / 2, side, side, 0, 0, SIDE, SIDE);
  return part;
}

/** As good as fits into what the server accepts. */
export async function toJpeg(picture: HTMLCanvasElement): Promise<Blob> {
  for (let quality = 0.9; quality > 0; quality -= 0.1) {
    const jpeg = await new Promise<Blob | null>((resolve) => picture.toBlob(resolve, "image/jpeg", quality));
    if (jpeg && jpeg.size <= PICTURE_BYTES) return jpeg;
  }
  throw new Error("The picture does not get small enough");
}
