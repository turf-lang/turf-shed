import { type KeyboardEvent, type ReactNode, type RefObject, useEffect, useRef } from "react";
import { Floating } from "./floating.tsx";

type Props = {
  /** The button that opens it. */
  anchor: RefObject<HTMLButtonElement | null>;
  label: string;
  className?: string;
  close: () => void;
  /** Buttons with the class `menu-item`, a menu role and a `tabIndex` of -1. */
  children: ReactNode;
};

/** A short menu above a button. The arrow keys move through it, and it closes when something else is pressed. */
export function FloatingMenu({ anchor, label, className = "", close, children }: Props) {
  const menu = useRef<HTMLDivElement>(null);
  const closeRef = useRef(close);
  closeRef.current = close;

  useEffect(() => {
    const button = anchor.current;
    const element = menu.current!;
    const first = element.querySelector<HTMLElement>("[aria-checked=true]") ?? element.querySelector<HTMLElement>(".menu-item");
    first?.focus({ preventScroll: true });
    function dismissOutside(event: Event) {
      const target = event.target as Node;
      if (!element.contains(target) && !button?.contains(target)) closeRef.current();
    }
    document.addEventListener("pointerdown", dismissOutside, true);
    return () => {
      document.removeEventListener("pointerdown", dismissOutside, true);
      if (element.contains(document.activeElement) || document.activeElement === document.body) {
        button?.focus({ preventScroll: true });
      }
    };
  }, [anchor]);

  function onKeyDown(event: KeyboardEvent) {
    if (event.key === "Escape" || event.key === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      return close();
    }
    const items = [...menu.current!.querySelectorAll<HTMLElement>(".menu-item")];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const next = {
      ArrowDown: (at + 1) % items.length,
      ArrowUp: at <= 0 ? items.length - 1 : at - 1,
      Home: 0,
      End: items.length - 1,
    }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    items[next]!.focus();
  }

  return (
    <Floating anchor={anchor}>
      <div ref={menu} className={`menu ${className}`} role="menu" aria-label={label} onKeyDown={onKeyDown}>
        {children}
      </div>
    </Floating>
  );
}
