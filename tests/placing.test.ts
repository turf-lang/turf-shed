import { expect, test } from "vitest";
import { centre, CLOSEST, move, place, type Placement, type Point, sideOf } from "../app/_lib/placing.ts";

const photo = { width: 400, height: 300 };
const CIRCLE = 100;

/** Which point of the picture lies under a point of the screen. */
const under = ({ x, y, zoom }: Placement, point: Point) => {
  const scale = sideOf(photo, zoom) / CIRCLE;
  return { x: x + point.x * scale, y: y + point.y * scale };
};

const drag = (from: Placement, x: number, y: number) => move(photo, from, { x: 0, y: 0 }, { x, y }, 1, CIRCLE);

test("a picture starts in the middle, as large as it can be", () => {
  expect(centre(photo)).toEqual({ x: 200, y: 150, zoom: 1 });
  expect(sideOf(photo, 1)).toBe(300);
});

test("what is under the finger stays under it", () => {
  const start = { x: 200, y: 150, zoom: 2 };
  const moved = move(photo, start, { x: 10, y: -5 }, { x: 22, y: 3 }, 1, CIRCLE);
  expect(under(moved, { x: 22, y: 3 })).toEqual(under(start, { x: 10, y: -5 }));

  const pinched = move(photo, start, { x: 10, y: -5 }, { x: 14, y: -2 }, 1.5, CIRCLE);
  expect(pinched.zoom).toBe(3);
  expect(under(pinched, { x: 14, y: -2 }).x).toBeCloseTo(under(start, { x: 10, y: -5 }).x);
  expect(under(pinched, { x: 14, y: -2 }).y).toBeCloseTo(under(start, { x: 10, y: -5 }).y);
});

test("a picture cannot leave the circle, however far it is dragged", () => {
  expect(drag(centre(photo), 1_000, 1_000)).toEqual({ x: 150, y: 150, zoom: 1 });
  expect(drag(centre(photo), -1_000, -1_000)).toEqual({ x: 250, y: 150, zoom: 1 });
  expect(drag({ x: 200, y: 150, zoom: 2 }, 1_000, 1_000)).toEqual({ x: 75, y: 75, zoom: 2 });
});

test("making it smaller brings it back into the circle", () => {
  expect(place(photo, { x: 75, y: 75, zoom: 1 })).toEqual({ x: 150, y: 150, zoom: 1 });
});

test("it gets neither smaller than the circle nor too close", () => {
  const pinch = (ratio: number) => move(photo, centre(photo), { x: 0, y: 0 }, { x: 0, y: 0 }, ratio, CIRCLE);
  expect(pinch(0.5)).toEqual(centre(photo));
  expect(pinch(50)).toEqual({ ...centre(photo), zoom: CLOSEST });
});

test("pinching on past the limit does not make the picture slide away", () => {
  const closest = { x: 200, y: 150, zoom: CLOSEST };
  expect(move(photo, closest, { x: 30, y: 20 }, { x: 30, y: 20 }, 2, CIRCLE)).toEqual(closest);
});
