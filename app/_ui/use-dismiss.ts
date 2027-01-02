import { type RefObject, useEffect, useRef } from "react";

/** Closes what floats above the page when something else is pressed, or with Escape, and gives the focus back. A press on
 * `toggle`, the button that also closes it, is left to that button. */
export function useDismiss(floating: RefObject<HTMLElement | null>, close: () => void, toggle?: RefObject<HTMLElement | null>) {
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    const element = floating.current!;
    function dismissOutside(event: Event) {
      const pressed = event.target as Node;
      if (!element.contains(pressed) && !toggle?.current?.contains(pressed)) closeRef.current();
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      // In a thread, Escape would also close the thread.
      event.stopPropagation();
      event.preventDefault();
      closeRef.current();
    }
    document.addEventListener("pointerdown", dismissOutside, true);
    document.addEventListener("keydown", onKeyDown, true);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside, true);
      document.removeEventListener("keydown", onKeyDown, true);
      if (element.contains(document.activeElement) || document.activeElement === document.body) {
        before?.focus({ preventScroll: true });
      }
    };
  }, [floating, toggle]);
}
