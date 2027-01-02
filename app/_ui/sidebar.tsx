import { useRouter } from "next/navigation";
import { type FormEvent, useRef, useState } from "react";
import type { Channel } from "../../src/message.ts";
import { ApiError, createChannel } from "../_lib/api.ts";
import { tidyName } from "../_lib/channels.ts";
import { findPerson } from "../_lib/people.ts";
import { Avatar } from "./avatar.tsx";
import { copyLink, type MenuItem, openInNewTab, useContextMenu } from "./context-menu.tsx";
import { HomeLink } from "./home-link.tsx";
import { Icon } from "./icon.tsx";
import Link from "./link.tsx";
import { Name, usePeople } from "./people.tsx";
import { STATUS_LABELS } from "./status.tsx";
import { StatusMenu } from "./status-menu.tsx";

type Props = {
  /** Null until the list has loaded. */
  channels: Channel[] | null;
  /** How many of the viewer's drafts wait for their approval. */
  toReview: number;
  /** How many proposals wait for the viewer, who owns them. */
  toDecide: number;
  /** How many updates the viewer has not seen. */
  newUpdates: number;
  open: string | null;
  viewer: string | null;
  /** The page that is open, when it is not a channel. */
  section: "for-you" | "handoffs" | "decisions" | "known-issues" | "updates" | null;
  markRead: (channel: Channel) => Promise<void>;
  rename: (channel: string) => void;
  isAdding: boolean;
  setIsAdding: (isAdding: boolean) => void;
  openSettings: () => void;
  openSwitcher: () => void;
};

export function Sidebar(props: Props) {
  const { channels, toReview, toDecide, newUpdates, open, viewer, section, markRead, rename, isAdding, setIsAdding, openSettings, openSwitcher } = props;
  const openMenu = useContextMenu();
  const newsCount = channels?.reduce((sum, channel) => sum + channel.newsCount, 0) ?? 0;

  function menuFor(channel: Channel): MenuItem[] {
    const path = `/channels/${channel.name}`;
    return [
      ...(channel.unread
        ? [{ label: "Mark as read", shortcut: "m", icon: "check", run: () => markRead(channel) } as const]
        : []),
      { label: "Open in new tab", shortcut: "o", icon: "open", run: () => openInNewTab(path) },
      { label: "Copy link", shortcut: "l", icon: "link", run: () => copyLink(path), done: "Link copied" },
      { label: "Rename channel", shortcut: "r", icon: "edit", run: () => rename(channel.name) },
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
            title="Find a channel, a handoff, a decision, a known issue or words in them (Ctrl+K, or ⌘K on a Mac)"
            onClick={openSwitcher}
          >
            <Icon name="search" className="sidebar-icon" />
            Find…
          </button>
          <Link className="sidebar-link" href="/for-you" aria-current={section === "for-you" ? "page" : undefined}>
            <Icon name="for-you" className="sidebar-icon" />
            For you
            {newsCount > 0 && <span className="count">{newsCount > 99 ? "99+" : newsCount} new</span>}
          </Link>
          <Link className="sidebar-link" href="/handoffs" aria-current={section === "handoffs" ? "page" : undefined}>
            <Icon name="handoff" className="sidebar-icon" />
            Handoffs
            {toReview > 0 && <span className="count">{toReview} to review</span>}
          </Link>
          <Link className="sidebar-link" href="/decisions" aria-current={section === "decisions" ? "page" : undefined}>
            <Icon name="decision" className="sidebar-icon" />
            Decisions
            {toDecide > 0 && <span className="count">{toDecide} to decide</span>}
          </Link>
          <Link
            className="sidebar-link"
            href="/known-issues"
            aria-current={section === "known-issues" ? "page" : undefined}
          >
            <Icon name="known-issue" className="sidebar-icon" />
            Known issues
          </Link>
          <Link className="sidebar-link" href="/updates" aria-current={section === "updates" ? "page" : undefined}>
            <Icon name="update" className="sidebar-icon" />
            Updates
            {newUpdates > 0 && <span className="count">{newUpdates > 99 ? "99+" : newUpdates} new</span>}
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
                <Icon name={isAdding ? "close" : "plus"} />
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
                          <span className="visually-hidden">You were mentioned or answered</span>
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
      {viewer !== null && <UserCard viewer={viewer} openSettings={openSettings} />}
    </nav>
  );
}

function UserCard({ viewer, openSettings }: { viewer: string; openSettings: () => void }) {
  const { people } = usePeople();
  const button = useRef<HTMLButtonElement>(null);
  const [isChoosing, setIsChoosing] = useState(false);
  const status = findPerson(people, viewer)?.status ?? null;
  return (
    <div className="user-card">
      <button
        ref={button}
        className="user-status"
        aria-haspopup="menu"
        aria-expanded={isChoosing}
        title="Set your status"
        onClick={() => setIsChoosing(!isChoosing)}
      >
        <Avatar name={viewer} showsStatus />
        <span className="user-name">
          <span className="clipped">
            <Name of={viewer} />
          </span>
          <span className="quiet">{status === null ? "Set your status" : STATUS_LABELS[status]}</span>
        </span>
      </button>
      <button
        className="icon-button"
        aria-label="Settings"
        title="Settings (Ctrl+Shift+P, or ⌘⇧P on a Mac)"
        aria-haspopup="dialog"
        aria-keyshortcuts="Control+Shift+P Meta+Shift+P"
        onClick={openSettings}
      >
        <Icon name="settings" />
      </button>
      {isChoosing && <StatusMenu anchor={button} viewer={viewer} close={() => setIsChoosing(false)} />}
    </div>
  );
}

function NewChannel({ onDone }: { onDone: () => void }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [problem, setProblem] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  async function create(event: FormEvent) {
    event.preventDefault();
    const tidy = tidyName(name);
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
  if (status === 409) return "Another channel has this name, or had it before.";
  if (status === 400) return "Use lowercase letters, numbers and hyphens, up to 40 characters.";
  if (status === 401) return "You’re signed out. Reload the page to sign in again.";
  return "The channel wasn’t created. Try again.";
}
