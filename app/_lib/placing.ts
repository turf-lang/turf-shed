export type Size = { width: number; height: number };
export type Point = { x: number; y: number };

/** Which part of a picture the circle holds: a square around a point of the picture, in the picture's own pixels. */
export type Placement = Point & { zoom: number };

export const CLOSEST = 4;

/** At a zoom of 1, the circle is as large as the picture allows. */
export function sideOf({ width, height }: Size, zoom: number): number {
  return Math.min(width, height) / zoom;
}

export function centre(size: Size): Placement {
  return { x: size.width / 2, y: size.height / 2, zoom: 1 };
}

/** The nearest placement where the picture fills the whole circle. */
export function place(size: Size, { x, y, zoom }: Placement): Placement {
  const half = sideOf(size, zoom) / 2;
  return { x: clamp(x, half, size.width - half), y: clamp(y, half, size.height - half), zoom };
}

/** Moves what is under `from` to `to`, and makes it `ratio` times as large. Points are pixels on the screen, counted from
 * the middle of a circle that is `circle` wide. */
export function move(size: Size, placement: Placement, from: Point, to: Point, ratio: number, circle: number): Placement {
  const zoom = clamp(placement.zoom * ratio, 1, CLOSEST);
  const before = sideOf(size, placement.zoom) / circle;
  const after = sideOf(size, zoom) / circle;
  return place(size, {
    x: placement.x + from.x * before - to.x * after,
    y: placement.y + from.y * before - to.y * after,
    zoom,
  });
}

function clamp(value: number, least: number, most: number): number {
  return Math.min(Math.max(value, least), most);
}
