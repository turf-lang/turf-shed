import { useCallback, useId, useRef, useState } from "react";
import { type Message, PIN_LIMIT } from "../../src/message.ts";
import { getJson } from "../_lib/api.ts";
import { formatMoment } from "../_lib/time.ts";
import { useApi } from "../_lib/use-api.ts";
import { Avatar } from "../_ui/avatar.tsx";
import Link from "../_ui/link.tsx";
import { Author, Profile } from "../_ui/people.tsx";
import { Loading } from "../_ui/loading.tsx";
import { MessageBody } from "./message-body.tsx";

/** The button in a channel's header, and the list of pinned messages it opens. */
export function Pins({ channel, viewer }: { channel: string; viewer: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();

  function place() {
    const { right, bottom } = button.current!.getBoundingClientRect();
    panel.current!.style.right = `${Math.max(8, innerWidth - right)}px`;
    panel.current!.style.top = `${bottom + 8}px`;
  }

  return (
    <>
      <button
        ref={button}
        className="icon-button pane-end"
        aria-label="Pinned messages"
        title="Pinned messages"
        popoverTarget={panelId}
      >
        <svg viewBox="0 0 20 20" aria-hidden="true">
          <path d="M7 3h6M8 3v5l-3 3.5h10L12 8V3M10 11.5V17" />
        </svg>
      </button>
      <div
        ref={panel}
        id={panelId}
        className="pins"
        popover="auto"
        role="dialog"
        aria-label="Pinned messages"
        onBeforeToggle={place}
        onToggle={(event) => setIsOpen(event.newState === "open")}
      >
        {isOpen && <PinList channel={channel} viewer={viewer} close={() => panel.current!.hidePopover()} />}
      </div>
    </>
  );
}

function PinList({ channel, viewer, close }: { channel: string; viewer: string; close: () => void }) {
  const pins = useApi(
    useCallback(
      (signal: AbortSignal) =>
        getJson<{ messages: Message[] }>(`/channels/${encodeURIComponent(channel)}/pins`, signal),
      [channel],
    ),
  );
  if (pins.status !== "ready") {
    return (
      <p className="pins-note quiet" role="status">
        {pins.status === "loading" ? <Loading /> : "The pinned messages didn’t load. Close this and try again."}
      </p>
    );
  }
  const { messages } = pins.data;
  if (messages.length === 0) {
    return <p className="pins-note quiet">Nothing is pinned yet. Pin a message to keep it easy to find.</p>;
  }
  return (
    <>
      <ul>
        {messages.map((message) => (
          <li key={message.id}>
            <Pin message={message} viewer={viewer} close={close} />
          </li>
        ))}
      </ul>
      {messages.length >= PIN_LIMIT && (
        <p className="pins-note quiet">This channel has all {PIN_LIMIT} pins it can. Unpin one to add another.</p>
      )}
    </>
  );
}

function Pin({ message, viewer, close }: { message: Message; viewer: string; close: () => void }) {
  const { id, channel, threadId, author, agent, createdAt, handoff, pinnedBy } = message;
  return (
    <article className="pin">
      <Profile who={{ name: author, agent }} isRepeated>
        <Avatar name={agent ?? author} isAgent={agent !== null} />
      </Profile>
      <div>
        <p className="post-by">
          <Author author={author} agent={agent} />{" "}
          <time className="quiet" dateTime={createdAt}>
            {formatMoment(createdAt)}
          </time>
        </p>
        <MessageBody message={message} viewer={viewer} />
        <p className="post-marks quiet">
          <span>Pinned by {pinnedBy}</span>
          <Link href={handoff ? `/handoffs/${handoff.id}` : `/channels/${channel}/${threadId ?? id}`} onClick={close}>
            {handoff ? "Read the handoff" : "Open thread"}
          </Link>
        </p>
      </div>
    </article>
  );
}
