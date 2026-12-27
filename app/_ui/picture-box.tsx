import { type KeyboardEvent, type PointerEvent, useEffect, useId, useRef } from "react";
import { cutPicture } from "../_lib/picture.ts";
import { centre, CLOSEST, move, place, type Placement, type Point, sideOf } from "../_lib/placing.ts";
import { Icon } from "./icon.tsx";

const MARGIN = 12;
const STEP = 8;
const MIDDLE = { x: 0, y: 0 };
const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -STEP, y: 0 },
  ArrowRight: { x: STEP, y: 0 },
  ArrowUp: { x: 0, y: -STEP },
  ArrowDown: { x: 0, y: STEP },
};

type Props = { picture: HTMLCanvasElement; use: (part: HTMLCanvasElement) => void; close: () => void };

/** Where a member drags and sizes a picture until the circle holds the right part of it. */
export function PictureBox({ picture, use, close }: Props) {
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const frame = useRef<HTMLCanvasElement>(null);
  const size = useRef<HTMLInputElement>(null);
  // Kept out of React's state, because a drag changes it with every frame.
  const placement = useRef(centre(picture));
  const fingers = useRef(new Map<number, Point>());

  useEffect(() => {
    dialog.current!.showModal();
    const observer = new ResizeObserver(draw);
    observer.observe(frame.current!);
    return () => observer.disconnect();
  }, []);

  function circleOf(canvas: HTMLCanvasElement): number {
    return Math.min(canvas.clientWidth, canvas.clientHeight) - 2 * MARGIN;
  }

  function draw() {
    const canvas = frame.current!;
    const { clientWidth: width, clientHeight: height } = canvas;
    canvas.width = width * devicePixelRatio;
    canvas.height = height * devicePixelRatio;
    const { x, y, zoom } = placement.current;
    const scale = circleOf(canvas) / sideOf(picture, zoom);
    const context = canvas.getContext("2d")!;
    context.scale(devicePixelRatio, devicePixelRatio);
    context.imageSmoothingQuality = "high";
    context.drawImage(picture, width / 2 - x * scale, height / 2 - y * scale, picture.width * scale, picture.height * scale);
  }

  function show(next: Placement) {
    placement.current = next;
    size.current!.value = String(next.zoom);
    draw();
  }

  /** The place of a finger, counted from the middle of the circle. */
  function pointOf(event: PointerEvent<HTMLCanvasElement>): Point {
    const { left, top, width, height } = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - left - width / 2, y: event.clientY - top - height / 2 };
  }

  function onPointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0 || fingers.current.size === 2) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    fingers.current.set(event.pointerId, pointOf(event));
  }

  function onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
    if (!fingers.current.has(event.pointerId)) return;
    const before = readHand(fingers.current);
    fingers.current.set(event.pointerId, pointOf(event));
    const after = readHand(fingers.current);
    show(move(picture, placement.current, before.middle, after.middle, after.spread / before.spread, circleOf(event.currentTarget)));
  }

  function onPointerEnd(event: PointerEvent<HTMLCanvasElement>) {
    fingers.current.delete(event.pointerId);
  }

  function onKeyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    const step = ARROWS[event.key];
    if (!step) return;
    event.preventDefault();
    show(move(picture, placement.current, MIDDLE, step, 1, circleOf(event.currentTarget)));
  }

  return (
    <dialog ref={dialog} className="settings" aria-labelledby={titleId} onClose={close}>
      <header className="pane-header">
        <h2 id={titleId}>Your picture</h2>
        <button className="icon-button pane-end" aria-label="Close without using it" onClick={() => dialog.current!.close()}>
          <Icon name="close" />
        </button>
      </header>
      <div className="picture-box">
        <div className="picture-frame">
          <canvas
            ref={frame}
            role="img"
            aria-label="Your picture. Move it with the arrow keys."
            tabIndex={0}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerEnd}
            onPointerCancel={onPointerEnd}
            onKeyDown={onKeyDown}
          />
        </div>
        <label className="picture-size">
          Size
          <input
            ref={size}
            type="range"
            min={1}
            max={CLOSEST}
            step={0.01}
            defaultValue={1}
            onChange={(event) => show(place(picture, { ...placement.current, zoom: event.target.valueAsNumber }))}
          />
        </label>
        <p className="quiet">Shed stores only this part, made small, without the place or the time a camera adds.</p>
        <div className="picture-actions">
          <button className="button" onClick={() => dialog.current!.close()}>
            Cancel
          </button>
          <button
            className="button primary"
            onClick={() => {
              use(cutPicture(picture, placement.current));
              dialog.current!.close();
            }}
          >
            Use this
          </button>
        </div>
      </div>
    </dialog>
  );
}

/** One finger only moves the picture. Two also change its size, by how far they are apart. */
function readHand(fingers: Map<number, Point>): { middle: Point; spread: number } {
  const [first, second] = [...fingers.values()] as [Point, Point | undefined];
  if (!second) return { middle: first, spread: 1 };
  return {
    middle: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
    spread: Math.max(1, Math.hypot(first.x - second.x, first.y - second.y)),
  };
}
