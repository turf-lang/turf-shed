import { type FocusEvent, type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { Floating } from "./floating.tsx";

const SHOWN_AFTER_MS = 300;

/** The same question as in the styles: a touch screen has nothing to point with. */
export const canHover = () => matchMedia("(hover: hover) and (pointer: fine)").matches;

/** Shows a few words beside a button while it is pointed at, or reached with the keyboard. Spread `target` on the button,
 * whose own label has to say the same, because screen readers do not hear the hint. */
export function useHint(content: ReactNode, { className = "hint", isBelow = false } = {}) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  function hide() {
    clearTimeout(timer.current);
    setAnchor(null);
  }

  const target = {
    onPointerEnter({ pointerType, currentTarget }: PointerEvent<HTMLElement>) {
      if (pointerType === "mouse") timer.current = setTimeout(() => setAnchor(currentTarget), SHOWN_AFTER_MS);
    },
    onPointerLeave: hide,
    onFocus({ currentTarget }: FocusEvent<HTMLElement>) {
      if (currentTarget.matches(":focus-visible") && canHover()) setAnchor(currentTarget);
    },
    onBlur: hide,
  };
  const hint = anchor && (
    <Floating anchor={{ current: anchor }} prefersBelow={isBelow} isCentred={!isBelow}>
      <div className={className} aria-hidden="true">
        {content}
      </div>
    </Floating>
  );
  return { target, hint, hide };
}
