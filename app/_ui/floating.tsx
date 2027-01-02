import { type ReactNode, type RefObject, useLayoutEffect, useRef } from "react";

const GAP_PX = 4;
const EDGE_PX = 8;

type Props = {
  anchor: RefObject<Pick<Element, "getBoundingClientRect"> | null>;
  prefersBelow?: boolean;
  isCentred?: boolean;
  children: ReactNode;
};

/** Floats above `anchor`, or below it where there is more room, and never covers it. `prefersBelow` turns that around. */
export function Floating({ anchor, prefersBelow = false, isCentred = false, children }: Props) {
  const element = useRef<HTMLDivElement>(null);

  // The children and the size of the anchor can change with every render.
  useLayoutEffect(() => {
    const floating = element.current!;
    if (!floating.matches(":popover-open")) floating.showPopover();
    place();

    function place() {
      const { top, bottom, left, width } = anchor.current!.getBoundingClientRect();
      // A phone's keyboard shrinks only the visual viewport.
      const { offsetTop: start = 0, height = innerHeight } = visualViewport ?? {};
      const above = top - GAP_PX - EDGE_PX - start;
      const below = start + height - bottom - GAP_PX - EDGE_PX;
      floating.style.maxHeight = "";
      const [first, second] = prefersBelow ? [below, above] : [above, below];
      const isAbove = (floating.offsetHeight <= first || first >= second) !== prefersBelow;
      floating.style.maxHeight = `${Math.max(0, isAbove ? above : below)}px`;
      const farthest = document.documentElement.clientWidth - floating.offsetWidth - EDGE_PX;
      const wanted = isCentred ? left + (width - floating.offsetWidth) / 2 : left;
      floating.style.left = `${Math.max(EDGE_PX, Math.min(wanted, farthest))}px`;
      floating.style.top = `${isAbove ? top - GAP_PX - floating.offsetHeight : bottom + GAP_PX}px`;
    }

    document.addEventListener("scroll", place, true);
    window.addEventListener("resize", place);
    visualViewport?.addEventListener("resize", place);
    visualViewport?.addEventListener("scroll", place);
    return () => {
      document.removeEventListener("scroll", place, true);
      window.removeEventListener("resize", place);
      visualViewport?.removeEventListener("resize", place);
      visualViewport?.removeEventListener("scroll", place);
    };
  });

  return (
    <div ref={element} className="floating" popover="manual">
      {children}
    </div>
  );
}
