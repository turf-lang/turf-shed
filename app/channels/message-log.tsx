import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "../_ui/icon.tsx";
import { isCalm } from "../_ui/touch.ts";

const NEAR_BOTTOM_PX = 80;

type Props = {
  label: string;
  newestId: number;
  /** 0 when there is nothing earlier to load. */
  oldestId: number;
  loadEarlier: (before: number) => Promise<void>;
  top?: ReactNode;
  children: ReactNode;
};

export function MessageLog({ label, newestId, oldestId, loadEarlier, top, children }: Props) {
  const log = useRef<HTMLDivElement>(null);
  const isAtBottom = useRef(true);
  const glidesTo = useRef<number | null>(null);
  const distanceToEnd = useRef<number | null>(null);
  const [hasNewBelow, setHasNewBelow] = useState(false);
  const [isFarUp, setIsFarUp] = useState(false);
  const [earlier, setEarlier] = useState<"idle" | "loading" | "failed">("idle");

  function scrollToEnd() {
    const element = log.current!;
    element.scrollTop = element.scrollHeight;
    setHasNewBelow(false);
  }

  /** Glides over the last screen at most, however far away the end is. */
  function glideToEnd() {
    if (isCalm()) return scrollToEnd();
    const element = log.current!;
    const { scrollHeight, clientHeight } = element;
    element.scrollTop = Math.max(element.scrollTop, scrollHeight - 2 * clientHeight);
    glidesTo.current = scrollHeight - clientHeight;
    element.scrollTo({ top: scrollHeight, behavior: "smooth" });
  }

  useLayoutEffect(() => {
    if (isAtBottom.current) scrollToEnd();
    else setHasNewBelow(true);
  }, [newestId]);

  // Earlier messages are added above, and the ones being read should not move.
  useLayoutEffect(() => {
    if (distanceToEnd.current === null) return;
    log.current!.scrollTop = log.current!.scrollHeight - distanceToEnd.current;
    distanceToEnd.current = null;
  }, [oldestId]);

  // A growing composer or a phone keyboard shrinks the log, which would hide the newest message.
  useLayoutEffect(() => {
    const observer = new ResizeObserver(() => {
      if (isAtBottom.current) scrollToEnd();
    });
    observer.observe(log.current!);
    return () => observer.disconnect();
  }, []);

  // A reaction makes the newest message taller, which would push it below the edge.
  useLayoutEffect(() => {
    const newest = log.current!.lastElementChild;
    if (!newest) return;
    const observer = new ResizeObserver(() => {
      if (isAtBottom.current) scrollToEnd();
    });
    observer.observe(newest);
    return () => observer.disconnect();
  }, [newestId]);

  async function showEarlier() {
    setEarlier("loading");
    try {
      const element = log.current!;
      distanceToEnd.current = element.scrollHeight - element.scrollTop;
      await loadEarlier(oldestId);
      setEarlier("idle");
    } catch {
      distanceToEnd.current = null;
      setEarlier("failed");
    }
  }

  return (
    <div className="log-frame">
      <div
        className="log"
        ref={log}
        role="log"
        aria-label={label}
        tabIndex={0}
        onScroll={({ currentTarget: element }) => {
          const distance = element.scrollHeight - element.scrollTop - element.clientHeight;
          isAtBottom.current = distance < NEAR_BOTTOM_PX;
          setIsFarUp(distance > element.clientHeight / 2);
          if (isAtBottom.current) setHasNewBelow(false);
        }}
        // The end may have moved during the glide.
        onScrollEnd={(event) => {
          if (glidesTo.current === null || Math.abs(event.currentTarget.scrollTop - glidesTo.current) > 1) return;
          glidesTo.current = null;
          scrollToEnd();
        }}
      >
        {top}
        {oldestId > 0 && (
          <button className="button log-earlier" disabled={earlier === "loading"} onClick={showEarlier}>
            {earlier === "failed" ? "That didn’t load. Try again" : "Show earlier messages"}
          </button>
        )}
        {children}
      </div>
      {(hasNewBelow || isFarUp) && (
        <button
          className="log-newest"
          data-new={hasNewBelow || undefined}
          aria-label={hasNewBelow ? undefined : "Go to the newest message"}
          // Someone who is writing keeps their place, and on a phone the keyboard.
          onMouseDown={(event) => event.preventDefault()}
          onClick={glideToEnd}
        >
          {hasNewBelow && "New messages"}
          <Icon name="down" />
        </button>
      )}
    </div>
  );
}
