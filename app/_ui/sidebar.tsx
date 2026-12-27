import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import type { Handoff } from "../../src/handoff.ts";
import type { Channel } from "../../src/message.ts";
import { ApiError, createChannel, getJson } from "../_lib/api.ts";
import { Avatar } from "./avatar.tsx";
import { copyLink, type MenuItem, openInNewTab, useContextMenu } from "./context-menu.tsx";
import { HomeLink } from "./home-link.tsx";
import Link from "./link.tsx";

type Props = {
  /** Null until the list has loaded. */
  channels: Channel[] | null;
  /** How many proposals wait for the viewer, who owns them. */
  toDecide: number;
  open: string | null;
  viewer: string | null;
  /** The page that is open, when it is not a channel. */
  section: "handoffs" | "decisions" | "known-issues" | null;
  markRead: (channel: Channel) => Promise<void>;
  isAdding: boolean;
  setIsAdding: (isAdding: boolean) => void;
  openSettings: () => void;
  openSwitcher: () => void;
};

export function Sidebar(props: Props) {
  const { channels, toDecide, open, viewer, section, markRead, isAdding, setIsAdding, openSettings, openSwitcher } = props;
  const draftCount = useDraftCount();
  const openMenu = useContextMenu();

  function menuFor(channel: Channel): MenuItem[] {
    const path = `/channels/${channel.name}`;
    return [
      ...(channel.unread
        ? [{ label: "Mark as read", shortcut: "m", icon: "check", run: () => markRead(channel) } as const]
        : []),
      { label: "Open in new tab", shortcut: "o", icon: "open", run: () => openInNewTab(path) },
      { label: "Copy link", shortcut: "l", icon: "link", run: () => copyLink(path), done: "Link copied" },
    ];
  }

  return (
    <nav className="sidebar" aria-label="Main">
      <div className="sidebar-header">
        <HomeLink />
      </div>
      <div className="sidebar-scroll">
        <div>
          <button
            className="sidebar-link"
            aria-haspopup="dialog"
            aria-keyshortcuts="Control+K Meta+K"
            title="Find a channel, a handoff, a decision or words in them (Ctrl+K, or ⌘K on a Mac)"
            onClick={openSwitcher}
          >
            <svg className="sidebar-icon" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M9 3.5a5.5 5.5 0 1 0 0 11 5.5 5.5 0 0 0 0-11M13 13l4 4" />
            </svg>
            Find…
          </button>
          <Link className="sidebar-link" href="/handoffs" aria-current={section === "handoffs" ? "page" : undefined}>
            <svg className="sidebar-icon" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M5 3h7l3 3v11H5zM8 9h4M8 12.5h4" />
            </svg>
            Handoffs
            {draftCount > 0 && <span className="count">{draftCount} to review</span>}
          </Link>
          <Link className="sidebar-link" href="/decisions" aria-current={section === "decisions" ? "page" : undefined}>
            <svg className="sidebar-icon" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M4 4h12v12H4zM7 10.2l2.2 2.2L13.2 8" />
            </svg>
            Decisions
            {toDecide > 0 && <span className="count">{toDecide} to decide</span>}
          </Link>
          <Link
            className="sidebar-link"
            href="/known-issues"
            aria-current={section === "known-issues" ? "page" : undefined}
          >
            <svg className="sidebar-icon" viewBox="0 0 20 20" aria-hidden="true">
              <path d="M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14M10 6.5v4.3M10 13.4v.1" />
            </svg>
            Known issues
          </Link>
        </div>
        {channels && (
          <div>
            <div className="sidebar-title">
              <h2>Channels</h2>
              <button
                className="icon-button"
                aria-label={isAdding ? "Cancel" : "New channel"}
                aria-expanded={isAdding}
                onClick={() => setIsAdding(!isAdding)}
              >
                <svg viewBox="0 0 20 20" aria-hidden="true">
                  <path d={isAdding ? "M5 5l10 10M15 5 5 15" : "M10 4v12M4 10h12"} />
                </svg>
              </button>
            </div>
            {isAdding && <NewChannel onDone={() => setIsAdding(false)} />}
            <ul>
              {channels.map((channel) => {
                const { name, unread, mentionId } = channel;
                return (
                  <li key={name}>
                    <Link
                      className="sidebar-link"
                      href={`/channels/${name}`}
                      aria-current={name === open ? "page" : undefined}
                      data-unread={unread || undefined}
                      onContextMenu={(event) =>
                        openMenu(event, {
                          label: `Channel ${name}`,
                          header: <strong className="clipped"># {name}</strong>,
                          items: menuFor(channel),
                        })
                      }
                    >
                      <span className="hash" aria-hidden="true">
                        #
                      </span>
                      <span className="clipped">{name}</span>
                      {unread && (
                        <span className="unread">
                          <span className="visually-hidden">Unread</span>
                        </span>
                      )}
                      {mentionId > 0 && (
                        <span className="count">
                          <span aria-hidden="true">@</span>
                          <span className="visually-hidden">You were mentioned</span>
                        </span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </div>
      {viewer !== null && (
        <button className="user-card" aria-haspopup="dialog" onClick={openSettings}>
          <Avatar name={viewer} />
          <span className="clipped">{viewer}</span>
          <svg viewBox="0 0 20 20" aria-hidden="true">
            <path d="M3 6h7M14 6h3M3 14h3M10 14h7M12 4a2 2 0 1 0 0 4 2 2 0 0 0 0-4M8 12a2 2 0 1 0 0 4 2 2 0 0 0 0-4" />
          </svg>
          <span className="visually-hidden">Settings</span>
        </button>
      )}
    </nav>
  );
}

function NewChannel({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function create(event: FormEvent) {
    event.preventDefault();
    const tidy = name.trim().toLowerCase().replace(/^#/, "").replace(/\s+/g, "-");
    if (!tidy || isSaving) return;
    setIsSaving(true);
    try {
      await createChannel(tidy);
      onDone();
      router.push(`/channels/${tidy}`);
    } catch (error) {
      setProblem(explain(error));
      setIsSaving(false);
    }
  }

  return (
    <form className="new-channel" onSubmit={create}>
      <label htmlFor="channel-name">Channel name</label>
      <input
        id="channel-name"
        value={name}
        onChange={(event) => setName(event.target.value)}
        placeholder="compiler"
        maxLength={41}
        autoFocus
        autoCapitalize="none"
        autoComplete="off"
        aria-describedby={problem ? "channel-problem" : undefined}
      />
      {problem && (
        <p id="channel-problem" className="problem" role="alert">
          {problem}
        </p>
      )}
      <button className="button primary" disabled={isSaving || !name.trim()}>
        Create channel
      </button>
    </form>
  );
}

function explain(error: unknown): string {
  const status = error instanceof ApiError ? error.status : null;
  if (status === 409) return "There’s already a channel with this name.";
  if (status === 400) return "Use lowercase letters, numbers and hyphens, up to 40 characters.";
  if (status === 401) return "You’re signed out. Reload the page to sign in again.";
  return "The channel wasn’t created. Try again.";
}

function useDraftCount(): number {
  const [count, setCount] = useState(0);
  useEffect(() => {
    function load() {
      if (document.visibilityState !== "visible") return;
      getJson<{ handoffs: Handoff[] }>("/handoffs?state=draft").then(
        ({ handoffs }) => setCount(handoffs.length),
        () => {},
      );
    }
    load();
    document.addEventListener("visibilitychange", load);
    return () => document.removeEventListener("visibilitychange", load);
  }, []);
  return count;
}
