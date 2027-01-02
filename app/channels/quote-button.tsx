import { type RefObject, useEffect, useMemo, useRef, useState } from "react";
import type { Message } from "../../src/message.ts";
import type { Messages } from "../_lib/chat.ts";
import { findQuote } from "../_lib/quotes.ts";
import { type MenuItem, useSelectionItem } from "../_ui/context-menu.tsx";
import { Floating } from "../_ui/floating.tsx";
import { Icon } from "../_ui/icon.tsx";

/** On a touch screen the selection keeps changing while its ends are dragged. */
const SETTLED_MS = 200;
const WIDTH_PX = 92;

type Props = {
  /** Only what is selected inside it counts. */
  pane: RefObject<HTMLElement | null>;
  messages: Messages;
  quote: (message: Message, words: string) => void;
};

type Selected = { message: Message; words: string; range: Range };

/** Shows under a selected part of a message, and offers the same in the right-click menu. */
export function QuoteButton({ pane, messages, quote }: Props) {
  const [selected, setSelected] = useState<Selected | null>(null);
  const latest = useRef({ messages, quote });
  latest.current = { messages, quote };

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let isDragging = false;
    function update() {
      clearTimeout(timer);
      if (isDragging) return setSelected(null);
      timer = setTimeout(() => setSelected(readSelection(pane.current!, latest.current.messages)), SETTLED_MS);
    }
    function onPointerDown({ pointerType, button }: PointerEvent) {
      isDragging = pointerType === "mouse" && button === 0;
    }
    function onPointerUp() {
      if (!isDragging) return;
      isDragging = false;
      update();
    }
    document.addEventListener("selectionchange", update);
    document.addEventListener("scroll", update, true);
    document.addEventListener("pointerdown", onPointerDown, true);
    document.addEventListener("pointerup", onPointerUp, true);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("selectionchange", update);
      document.removeEventListener("scroll", update, true);
      document.removeEventListener("pointerdown", onPointerDown, true);
      document.removeEventListener("pointerup", onPointerUp, true);
    };
  }, [pane]);

  const item = useMemo((): MenuItem | null => {
    if (!selected) return null;
    const run = () => {
      getSelection()?.removeAllRanges();
      setSelected(null);
      latest.current.quote(selected.message, selected.words);
    };
    return { label: "Quote", shortcut: "q", icon: "quote", run };
  }, [selected]);
  useSelectionItem(item);

  const anchor = useMemo(() => ({ current: selected && { getBoundingClientRect: () => endOf(selected.range) } }), [selected]);
  if (!item) return null;
  return (
    <Floating anchor={anchor} prefersBelow>
      {/* Pressing it must not take the selection away first. */}
      <button className="quote-button" onPointerDown={(event) => event.preventDefault()} onClick={item.run}>
        <Icon name="quote" />
        Quote
      </button>
    </Floating>
  );
}

function readSelection(pane: HTMLElement, messages: Messages): Selected | null {
  const selection = getSelection();
  if (!selection || selection.isCollapsed) return null;
  const range = selection.getRangeAt(0).cloneRange();
  const first = range.startContainer;
  const body = (first instanceof Element ? first : first.parentElement)?.closest<HTMLElement>(".post-body");
  if (!body || !pane.contains(body)) return null;
  const message = messages.get(Number(body.closest<HTMLElement>(".post")!.dataset.id));
  const words = message && findQuote(message.body, selection.toString());
  if (!message || !words) return null;
  // Three clicks select a paragraph up to the start of what comes after it.
  if (!body.contains(range.endContainer)) range.setEnd(body, body.childNodes.length);
  const { top, bottom } = body.closest(".log")!.getBoundingClientRect();
  const end = endOf(range);
  return end.bottom > top && end.bottom < bottom ? { message, words, range } : null;
}

/** Where the button can stand below the last selected words. */
function endOf(range: Range): DOMRect {
  const last = Array.from(range.getClientRects()).at(-1) ?? range.getBoundingClientRect();
  const left = Math.max(last.left, last.right - WIDTH_PX);
  return new DOMRect(left, last.top, last.right - left, last.height);
}
