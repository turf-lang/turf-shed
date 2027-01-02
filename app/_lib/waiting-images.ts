import { IMAGE_LIMIT } from "../../src/image.ts";
import { refusalOf, type SmallImage, TOO_MANY, type WaitingImage } from "./images.ts";

const NONE: WaitingImage[] = [];
const waiting = new Map<string, WaitingImage[]>();
const listeners = new Set<() => void>();

/** The images that wait in each message box, until the page reloads. */
export const waitingImages = {
  listen(listener: () => void) {
    listeners.add(listener);
    return () => void listeners.delete(listener);
  },

  in: (box: string): WaitingImage[] => waiting.get(box) ?? NONE,

  /** Adds them in this order. `refuse` hears why one was left out, which can be later. */
  add(box: string, files: File[], shrink: (file: File) => Promise<SmallImage>, refuse: (why: string) => void) {
    for (const file of files) {
      const why = refusalOf(file) ?? (this.in(box).length >= IMAGE_LIMIT ? TOO_MANY : null);
      if (why) {
        refuse(why);
        continue;
      }
      const { name } = file;
      const image = { id: crypto.randomUUID(), name, source: URL.createObjectURL(file), isReady: false, small: shrink(file) };
      set(box, [...this.in(box), image]);
      finish(box, image, refuse);
    }
  },

  remove(box: string, id: string) {
    forget(this.in(box).filter((image) => image.id === id));
    set(box, this.in(box).filter((image) => image.id !== id));
  },

  /** Empties the box. Whoever takes them gives them back, or forgets them. */
  take(box: string): WaitingImage[] {
    const taken = this.in(box);
    set(box, NONE);
    return taken;
  },

  /** Puts them before those that were added since. */
  giveBack(box: string, images: WaitingImage[], refuse: (why: string) => void) {
    set(box, [...images, ...this.in(box)]);
    for (const image of images) if (!image.isReady) finish(box, image, refuse);
  },

  /** For a channel with a new name: takes along the images in its box and in those of its threads. */
  move(from: string, to: string) {
    for (const box of [...waiting.keys()]) {
      if (box === from || box.startsWith(`${from}/`)) this.giveBack(to + box.slice(from.length), this.take(box), () => {});
    }
  },

  forget,
};

/** Marks the image as ready once it is small, unless it has left the box by then. */
function finish(box: string, { id, name, small }: WaitingImage, refuse: (why: string) => void) {
  small.then(
    // The original can be large, so the page shows the small one as soon as it exists.
    ({ file }) => replace(box, id, (old) => ({ ...old, source: URL.createObjectURL(file), isReady: true })),
    () => {
      if (!waitingImages.in(box).some((one) => one.id === id)) return;
      waitingImages.remove(box, id);
      refuse(`${name} couldn’t be opened.`);
    },
  );
}

function replace(box: string, id: string, change: (image: WaitingImage) => WaitingImage) {
  const old = waitingImages.in(box).find((image) => image.id === id);
  if (!old) return;
  set(box, waitingImages.in(box).map((image) => (image === old ? change(image) : image)));
  forget([old]);
}

function forget(images: WaitingImage[]) {
  for (const { source } of images) URL.revokeObjectURL(source);
}

function set(box: string, images: WaitingImage[]) {
  if (images.length > 0) waiting.set(box, images);
  else waiting.delete(box);
  for (const listener of listeners) listener();
}
