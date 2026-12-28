import { type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { Icon } from "./icon.tsx";

type Props = {
  sources: string[];
  /** Which one shows first. */
  start: number;
  close: () => void;
  /** Says whose images these are. */
  children: ReactNode;
};

/** Shows images large, one at a time. They lie side by side and scroll, so a phone swipes between them by itself. */
export function ImageViewer({ sources, start, close, children }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const track = useRef<HTMLUListElement>(null);
  const [index, setIndex] = useState(start);

  useEffect(() => {
    dialog.current!.showModal();
    const { clientWidth } = track.current!;
    track.current!.scrollTo({ left: start * clientWidth, behavior: "instant" });
  }, [start]);

  function show(next: number) {
    if (next < 0 || next >= sources.length) return;
    const isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    track.current!.scrollTo({ left: next * track.current!.clientWidth, behavior: isCalm ? "instant" : "smooth" });
  }

  function onKeyDown(event: KeyboardEvent) {
    // In a thread, Escape would also close the thread.
    event.stopPropagation();
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (step === undefined) return;
    event.preventDefault();
    show(index + step);
  }

  return (
    <dialog
      ref={dialog}
      className="viewer"
      aria-label="Image"
      onClose={close}
      onKeyDown={onKeyDown}
      // The browser's own menu can save or copy the image.
      onContextMenu={(event) => event.stopPropagation()}
    >
      <header>
        {children}
        <button type="button" className="icon-button" aria-label="Close" onClick={() => dialog.current!.close()}>
          <Icon name="close" />
        </button>
      </header>
      <ul
        ref={track}
        onScroll={({ currentTarget: { scrollLeft, clientWidth } }) => setIndex(Math.round(scrollLeft / clientWidth))}
        onClick={(event) => !(event.target instanceof HTMLImageElement) && dialog.current!.close()}
      >
        {sources.map((source, at) => (
          <li key={source} aria-hidden={at !== index}>
            <img src={source} alt={sources.length === 1 ? "The image" : `Image ${at + 1} of ${sources.length}`} />
          </li>
        ))}
      </ul>
      {sources.length > 1 && (
        <>
          <button type="button" className="icon-button viewer-step" aria-label="Previous image" disabled={index === 0} onClick={() => show(index - 1)}>
            <Icon name="left" />
          </button>
          <button
            type="button"
            className="icon-button viewer-step"
            aria-label="Next image"
            disabled={index === sources.length - 1}
            onClick={() => show(index + 1)}
          >
            <Icon name="right" />
          </button>
          <p className="quiet" role="status">
            {index + 1} of {sources.length}
          </p>
        </>
      )}
    </dialog>
  );
}
