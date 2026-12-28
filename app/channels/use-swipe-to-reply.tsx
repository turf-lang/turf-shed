import { type PointerEvent, type RefObject, useRef, useState } from "react";
import type { Point } from "../_lib/placing.ts";
import { isPull, pulled, REPLY_AT, startsAtEdge } from "../_lib/swipe.ts";
import { Icon } from "../_ui/icon.tsx";

const RETURN_MS = 200;

/** `from` is where the message would be at rest under the finger, or null until the finger pulls it. */
type Finger = { id: number; start: Point; from: number | null };

/** Pulling a message to the left on a touch screen replies to it. Spread `handlers` on the message and show `arrow` in it.
 * `reply` is null when the message cannot be answered. */
export function useSwipeToReply(post: RefObject<HTMLElement | null>, reply: (() => void) | null) {
  const finger = useRef<Finger | null>(null);
  const goingBack = useRef<Animation | null>(null);
  const [arrowAt, setArrowAt] = useState<number | null>(null);

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    if (finger.current) return letGo();
    if (!reply || event.pointerType !== "touch" || startsAtEdge(event.clientX, innerWidth)) return;
    if (movesByItself(event.target as Element)) return;
    finger.current = { id: event.pointerId, start: { x: event.clientX, y: event.clientY }, from: null };
  }

  function onPointerMove({ pointerId, clientX, clientY }: PointerEvent<HTMLElement>) {
    const held = finger.current;
    if (held?.id !== pointerId) return;
    if (held.from === null) {
      const decided = isPull({ x: clientX - held.start.x, y: clientY - held.start.y });
      if (decided === null) return;
      if (!decided || !getSelection()!.isCollapsed) {
        finger.current = null;
        return;
      }
      held.from = clientX + catchIt();
      post.current!.setPointerCapture(pointerId);
      setArrowAt(middleInView(post.current!));
    }
    const distance = pulled(held.from - clientX);
    // A render for every movement would trail behind the finger.
    post.current!.style.transform = `translateX(${-distance}px)`;
    post.current!.toggleAttribute("data-replies", distance >= REPLY_AT);
  }

  function onPointerUp({ pointerId }: PointerEvent<HTMLElement>) {
    if (finger.current?.id !== pointerId) return;
    const isFarEnough = finger.current.from !== null && post.current!.hasAttribute("data-replies");
    letGo();
    if (isFarEnough) reply?.();
  }

  function onPointerCancel({ pointerId }: PointerEvent<HTMLElement>) {
    if (finger.current?.id === pointerId) letGo();
  }

  /** Stops a message that is still on its way back, and says how far it was pulled. */
  function catchIt(): number {
    if (goingBack.current?.playState !== "running") return 0;
    const { m41 } = new DOMMatrix(getComputedStyle(post.current!).transform);
    goingBack.current.cancel();
    return -m41;
  }

  function letGo() {
    const wasPulled = finger.current!.from !== null;
    finger.current = null;
    if (!wasPulled) return;
    const element = post.current!;
    const { transform } = element.style;
    element.style.transform = "";
    const isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    goingBack.current = element.animate([{ transform }, { transform: "none" }], {
      duration: isCalm ? 0 : RETURN_MS,
      easing: "cubic-bezier(0.22, 1, 0.36, 1)",
    });
    goingBack.current.onfinish = () => {
      element.removeAttribute("data-replies");
      setArrowAt(null);
    };
  }

  const arrow = arrowAt !== null && (
    <span className="swipe-reply" style={{ top: arrowAt }} aria-hidden="true">
      <Icon name="reply" />
    </span>
  );
  return { handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel }, arrow };
}

/** Wide code scrolls sideways, and what opens above a message is still inside it. */
function movesByItself(target: Element): boolean {
  if (target.closest("dialog, [popover]")) return true;
  const code = target.closest(".post-code");
  return code !== null && code.scrollWidth > code.clientWidth;
}

/** A message can be longer than the screen. */
function middleInView(post: HTMLElement): number {
  const message = post.getBoundingClientRect();
  const log = post.closest(".log")!.getBoundingClientRect();
  return (Math.max(message.top, log.top) + Math.min(message.bottom, log.bottom)) / 2 - message.top;
}
