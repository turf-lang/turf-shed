import { usePathname } from "next/navigation";
import { type PointerEvent, type RefObject, useLayoutEffect, useRef } from "react";
import type { Point } from "../_lib/placing.ts";
import { directionOf, EASING, glideTime, goesThrough, type Sample, speedOf, startsAtEdge } from "../_lib/swipe.ts";
import { isCalm, isTaken } from "./touch.ts";

/** A screen that moves over the one under it, between the place where it rests and the place where `go` is due. */
type Move = { screen: HTMLElement; restsAt: number; goesTo: number; go: () => void };

/** `grabbedAt` is where the screen was when the finger took it, or null until the finger moves sideways. */
type Finger = { id: number; start: Point; grabbedAt: number | null; samples: Sample[] };

/** On a phone, a swipe to the right does what the arrow at the top left does, and one to the left goes from the list to the
 * channel that was open last. Spread the result on the shell. */
export function useSwipeScreens(shell: RefObject<HTMLDivElement | null>, openLast: () => void) {
  const pathname = usePathname();
  const finger = useRef<Finger | null>(null);
  const move = useRef<Move | null>(null);
  const glide = useRef<Animation | null>(null);
  const isLeaving = useRef(false);

  // Until the next page is there, the screen has to stay where it went.
  useLayoutEffect(() => putBack, [pathname]);

  function putBack() {
    glide.current?.cancel();
    glide.current = null;
    finger.current = null;
    isLeaving.current = false;
    if (!move.current) return;
    move.current.screen.style.transform = "";
    delete move.current.screen.dataset.moves;
    delete shell.current?.dataset.swipe;
    move.current = null;
  }

  function onPointerDown(event: PointerEvent<HTMLElement>) {
    if (isLeaving.current) return;
    if (finger.current) return letGo(event.timeStamp);
    if (event.pointerType !== "touch" || startsAtEdge(event.clientX, innerWidth)) return;
    if (!matchMedia("(max-width: 760px)").matches || isTaken(event.target as Element, shell.current!)) return;
    const start = { x: event.clientX, y: event.clientY };
    finger.current = { id: event.pointerId, start, grabbedAt: null, samples: [] };
    if (!glide.current) return;
    finger.current.grabbedAt = new DOMMatrix(getComputedStyle(move.current!.screen).transform).m41;
    show(finger.current.grabbedAt);
    glide.current.cancel();
    glide.current = null;
  }

  function onPointerMove(event: PointerEvent<HTMLElement>) {
    const held = finger.current;
    if (held?.id !== event.pointerId) return;
    if (held.grabbedAt === null) {
      const direction = directionOf({ x: event.clientX - held.start.x, y: event.clientY - held.start.y });
      if (direction === null) return;
      move.current = direction === "up-or-down" ? null : begin(shell.current!, direction, openLast);
      if (!move.current) {
        finger.current = null;
        return;
      }
      held.grabbedAt = move.current.restsAt;
      held.start.x = event.clientX;
      shell.current!.setPointerCapture(event.pointerId);
    }
    held.samples.push({ x: event.clientX, at: event.timeStamp });
    show(Math.min(Math.max(held.grabbedAt + event.clientX - held.start.x, 0), innerWidth));
  }

  function onPointerEnd(event: PointerEvent<HTMLElement>) {
    if (finger.current?.id === event.pointerId) letGo(event.timeStamp);
  }

  function show(x: number) {
    move.current!.screen.style.transform = `translateX(${x}px)`;
  }

  function letGo(now: number) {
    const { grabbedAt, samples } = finger.current!;
    finger.current = null;
    if (grabbedAt === null) return;
    const { screen, restsAt, goesTo, go } = move.current!;
    const x = new DOMMatrix(screen.style.transform).m41;
    const speed = speedOf(samples, now);
    const isThrough = goesThrough(Math.abs(x - restsAt), goesTo > restsAt ? speed : -speed, innerWidth);
    const end = isThrough ? goesTo : restsAt;
    const animation = screen.animate([{ transform: `translateX(${x}px)` }, { transform: `translateX(${end}px)` }], {
      duration: isCalm() ? 0 : glideTime(Math.abs(end - x), speed),
      easing: EASING,
    });
    show(end);
    glide.current = animation;
    animation.onfinish = () => {
      if (!isThrough) return putBack();
      glide.current = null;
      isLeaving.current = true;
      go();
    };
  }

  return { onPointerDown, onPointerMove, onPointerUp: onPointerEnd, onPointerCancel: onPointerEnd };
}

/** Uncovers the screen that a swipe leads to, or returns null when it leads nowhere. */
function begin(shell: HTMLElement, direction: "left" | "right", openLast: () => void): Move | null {
  if (shell.dataset.view === "channels") {
    const last = direction === "left" ? shell.querySelector<HTMLElement>(".chat-main[data-peek]") : null;
    return last && uncover(shell, "last-channel", { screen: last, restsAt: innerWidth, goesTo: 0, go: openLast });
  }
  const pane = shell.querySelector<HTMLElement>({ thread: ".chat-thread", channel: ".chat-main" }[shell.dataset.view!] ?? ".page");
  // What was typed in a form would be lost.
  if (direction === "left" || !pane || pane.matches(".page:has(form)")) return null;
  const inPage = pane.querySelector<HTMLAnchorElement>(".back");
  const arrow = inPage ?? pane.querySelector<HTMLAnchorElement>(".pane-back");
  if (!arrow) return null;
  const from = { restsAt: 0, goesTo: innerWidth, go: () => arrow.click() };
  // Both pages have the same header, so it stays.
  if (inPage) return uncover(shell, "page", { screen: pane.querySelector("main")!, ...from });
  return uncover(shell, shell.dataset.view === "thread" ? "channel" : "list", { screen: pane, ...from });
}

function uncover(shell: HTMLElement, under: "last-channel" | "page" | "channel" | "list", move: Move): Move {
  shell.dataset.swipe = under;
  move.screen.dataset.moves = "";
  return move;
}
