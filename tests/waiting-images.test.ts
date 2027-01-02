import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { fitWithin, refusalOf, type SmallImage, TOO_MANY } from "../app/_lib/images.ts";
import { waitingImages } from "../app/_lib/waiting-images.ts";

const BOX = "general";
const small: SmallImage = { file: new Blob(["small"]), width: 10, height: 10 };
const png = (name: string) => new File(["pixels"], name, { type: "image/png" });
const settle = () => new Promise((resolve) => setTimeout(resolve));
const namesIn = (box: string) => waitingImages.in(box).map(({ name }) => name);

let shown: Set<string>;
let refused: string[];
const refuse = (why: string) => void refused.push(why);
const add = (files: File[], shrink = async () => small) => waitingImages.add(BOX, files, shrink, refuse);

beforeEach(() => {
  shown = new Set();
  refused = [];
  let count = 0;
  vi.spyOn(URL, "createObjectURL").mockImplementation(() => {
    shown.add(`blob:${++count}`);
    return `blob:${count}`;
  });
  vi.spyOn(URL, "revokeObjectURL").mockImplementation((source) => void shown.delete(source));
});

afterEach(() => {
  waitingImages.forget(waitingImages.take(BOX));
  vi.restoreAllMocks();
});

test("images keep the order in which they were added, in their own box only", async () => {
  add([png("a"), png("b")]);
  add([png("c")]);
  await settle();
  expect(namesIn(BOX)).toEqual(["a", "b", "c"]);
  expect(waitingImages.in(BOX).every(({ isReady }) => isReady)).toBe(true);
  expect(namesIn("other")).toEqual([]);
});

test("the fifth image is refused, and so is a file that is no image", () => {
  add([png("a"), new File(["x"], "notes.pdf", { type: "application/pdf" }), png("b"), png("c"), png("d"), png("e")]);
  expect(namesIn(BOX)).toEqual(["a", "b", "c", "d"]);
  expect(refused).toEqual(["notes.pdf isn’t an image.", TOO_MANY]);
  expect(refusalOf({ name: "party.gif", type: "image/gif" })).toContain("GIF");
});

test("an image that cannot be opened leaves the box, and says so", async () => {
  add([png("a")], () => Promise.reject(new Error("broken")));
  await settle();
  expect(namesIn(BOX)).toEqual([]);
  expect(refused).toEqual(["a couldn’t be opened."]);
});

test("one that was removed before it failed says nothing", async () => {
  add([png("a")], () => Promise.reject(new Error("broken")));
  waitingImages.remove(BOX, waitingImages.in(BOX)[0]!.id);
  await settle();
  expect(refused).toEqual([]);
});

test("images that were not sent come back first, and still get ready", async () => {
  let finish!: (image: SmallImage) => void;
  add([png("a")], () => new Promise((resolve) => (finish = resolve)));
  const taken = waitingImages.take(BOX);
  add([png("b")]);
  waitingImages.giveBack(BOX, taken, refuse);
  expect(namesIn(BOX)).toEqual(["a", "b"]);
  finish(small);
  await settle();
  expect(waitingImages.in(BOX).map(({ isReady }) => isReady)).toEqual([true, true]);
});

test("the browser's memory is freed once an image is removed or sent", async () => {
  add([png("a"), png("b")]);
  await settle();
  expect(shown.size).toBe(2);
  waitingImages.remove(BOX, waitingImages.in(BOX)[0]!.id);
  waitingImages.forget(waitingImages.take(BOX));
  expect(shown.size).toBe(0);
});

test.each([
  [{ width: 4_000, height: 3_000 }, { width: 2_000, height: 1_500 }],
  [{ width: 1_000, height: 8_000 }, { width: 250, height: 2_000 }],
  [{ width: 300, height: 200 }, { width: 300, height: 200 }],
  [{ width: 30_000, height: 2 }, { width: 2_000, height: 1 }],
])("%o is sent as %o", (photo, sent) => expect(fitWithin(photo, 2_000)).toEqual(sent));

test("images move along when their channel gets a new name, also while one is still being made small", async () => {
  let finish = (_: SmallImage) => {};
  add([png("a")], () => new Promise((resolve) => (finish = resolve)));
  waitingImages.move(BOX, "lounge");
  expect([namesIn(BOX), namesIn("lounge")]).toEqual([[], ["a"]]);
  finish(small);
  await settle();
  expect(waitingImages.in("lounge")[0]!.isReady).toBe(true);
  waitingImages.forget(waitingImages.take("lounge"));
  expect(shown.size).toBe(0);
});
