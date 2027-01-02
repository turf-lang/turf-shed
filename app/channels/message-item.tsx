import { useRouter } from "next/navigation";
import { type ComponentProps, type MouseEvent, type RefObject, useEffect, useRef, useState } from "react";
import type { ThreadDecision } from "../../src/decision.ts";
import type { ThreadKnownIssue } from "../../src/known-issue.ts";
import { type Answered, type Message, type MessageHandoff, REACTIONS } from "../../src/message.ts";
import { ApiError } from "../_lib/api.ts";
import { canEdit, type Entry } from "../_lib/chat.ts";
import { plainText } from "../_lib/notes.ts";
import { REACTION_LOOKS } from "../_lib/reactions.ts";
import { formatDay, formatMoment, formatTime } from "../_lib/time.ts";
import { useClock } from "../_lib/use-preferences.ts";
import { Avatar } from "../_ui/avatar.tsx";
import { WithGaps } from "../_ui/parts.tsx";
import { Author, Name, Profile } from "../_ui/people.tsx";
import { copyLink, type MenuItem, useContextMenu } from "../_ui/context-menu.tsx";
import { ThreadDecisionState } from "../_ui/decision-state.tsx";
import { canHover, useHint } from "../_ui/hint.tsx";
import { Icon, type IconName } from "../_ui/icon.tsx";
import { useLeakBox } from "../_ui/leak-box.tsx";
import { ThreadKnownIssueState } from "../_ui/known-issue-state.tsx";
import Link from "../_ui/link.tsx";
import { Answers } from "./answers.tsx";
import { MessageBody } from "./message-body.tsx";
import { MessageEditor } from "./message-editor.tsx";
import { MessageImages } from "./message-images.tsx";
import { ReactionChoices, ReactionPanel, Reactions, useReacting } from "./reactions.tsx";
import type { Chat } from "./use-chat.ts";
import { useSwipeToReply } from "./use-swipe-to-reply.tsx";
import type { Target } from "./use-target.ts";

/** Which message is being edited in this pane, if any. */
export type Editing = { id: number | null; set: (id: number | null) => void };

/** Brings a message into view, wherever it is. */
export type GoTo = (message: Pick<Message, "id" | "channel" | "threadId">) => void;

type Props = {
  entry: Entry;
  viewer: string;
  chat: Pick<Chat, "edit" | "pin" | "react" | "remove">;
  editing: Editing;
  target: Target | null;
  goTo: GoTo;
  /** Makes the next message from this pane answer this one. */
  answer: (message: Message) => void;
  isInThread?: boolean;
};

export function MessageItem({ entry, viewer, chat, editing, target, goTo, answer, isInThread = false }: Props) {
  useClock();
  const { message, startsDay, startsNew, isGrouped, showsAnswers } = entry;
  const { id, author, agent, body, createdAt, editedAt, pinnedAt, deletedAt, redactedAt } = message;
  const threadHref = `/channels/${message.channel}/${id}`;
  const canStartThread = !isInThread && !deletedAt && message.replyCount === 0;
  // In a thread, the box below already answers the message that started it.
  const canAnswer = !deletedAt && !(isInThread && message.threadId === null);
  const canDelete = !deletedAt && author === viewer;
  const isEditable = canEdit(message, viewer);
  const isEditing = isEditable && editing.id === id;
  const router = useRouter();
  const openMenu = useContextMenu();
  const openLeakBox = useLeakBox();
  const post = useRef<HTMLElement>(null);
  const actions = useRef<HTMLDivElement>(null);
  const counts = useRef<HTMLDivElement>(null);
  const reacting = useReacting(message, viewer, chat.react);
  const swipe = useSwipeToReply(post, canAnswer && !isEditing ? () => answer(message) : null);
  const [panelAt, setPanelAt] = useState<RefObject<HTMLElement | null> | null>(null);
  const [isTapped, setIsTapped] = useState(false);
  const { mentionedDecision, mentionedKnownIssue } = message;
  // The thread already shows what came of it.
  const decision = message.decisions.some((one) => one.id === mentionedDecision?.id) ? null : mentionedDecision;
  const knownIssue = message.knownIssues.some((one) => one.id === mentionedKnownIssue?.id) ? null : mentionedKnownIssue;
  const chosen = target?.id === id ? target : null;

  useEffect(() => {
    if (!chosen) return;
    post.current!.scrollIntoView({ block: "center" });
    post.current!.dataset.found = "";
    chosen.reached();
  }, [chosen]);

  useEffect(() => {
    if (!isTapped) return;
    actions.current?.scrollIntoView({ block: "nearest" });
    function closeOutside(event: Event) {
      if (!post.current!.contains(event.target as Node)) setIsTapped(false);
    }
    document.addEventListener("pointerdown", closeOutside, true);
    return () => document.removeEventListener("pointerdown", closeOutside, true);
  }, [isTapped]);

  /** Without a mouse to point with, a tap on a message shows its actions, and another one hides them. */
  function onClick({ target }: MouseEvent) {
    if (canHover() || deletedAt || isEditing || !getSelection()!.isCollapsed) return;
    if (!(target as Element).closest("a, button, dialog, [popover], .post-actions")) setIsTapped(!isTapped);
  }

  function reply() {
    setIsTapped(false);
    answer(message);
  }

  function menuItems(): MenuItem[] {
    if (deletedAt) return [];
    const handoff = message.handoff ?? message.mentionedHandoff;
    const decisionId = message.decisionId ?? message.decisions.at(-1)?.id ?? message.mentionedDecision?.id;
    const knownIssueId = message.knownIssueId ?? message.knownIssues.at(-1)?.id ?? message.mentionedKnownIssue?.id;
    const link = `/channels/${message.channel}/${message.threadId ?? id}`;
    const items: (MenuItem | false)[] = [
      canAnswer && { label: "Reply", shortcut: "r", icon: "reply", run: () => answer(message) },
      !isInThread && {
        label: message.replyCount > 0 ? "Open thread" : "Reply in thread",
        shortcut: "t",
        icon: "thread",
        run: () => router.push(threadHref),
      },
      handoff !== null && {
        label: "Read the handoff",
        shortcut: "h",
        icon: "handoff",
        run: () => router.push(`/handoffs/${handoff.id}`),
      },
      decisionId !== undefined && {
        label: "Read the decision",
        shortcut: "o",
        icon: "decision",
        run: () => router.push(`/decisions/${decisionId}`),
      },
      knownIssueId !== undefined && {
        label: "Read the known issue",
        shortcut: "i",
        icon: "known-issue",
        run: () => router.push(`/known-issues/${knownIssueId}`),
      },
      !message.isOnlyImages && {
        label: "Copy text",
        shortcut: "c",
        icon: "copy",
        run: () => navigator.clipboard.writeText(body),
        done: "Text copied",
      },
      {
        label: message.threadId === null ? "Copy link" : "Copy link to thread",
        shortcut: "l",
        icon: "link",
        run: () => copyLink(link),
        done: "Link copied",
      },
      {
        label: pinnedAt ? "Unpin" : "Pin to channel",
        shortcut: "p",
        icon: "pin",
        run: () => chat.pin(message, !pinnedAt),
        explain: explainPin,
      },
      isEditable && { label: "Edit", shortcut: "e", icon: "edit", run: () => editing.set(id) },
      { label: "Remove a leaked key", shortcut: "k", icon: "key", run: openLeakBox, startsGroup: true },
      canDelete && {
        label: "Delete",
        shortcut: "d",
        icon: "trash",
        run: () => chat.remove(message),
        question: "Delete for everyone?",
      },
    ];
    return items.filter((item) => item !== false);
  }

  return (
    <>
      {(startsDay || startsNew) && (
        <p className="rule" data-new={startsNew || undefined}>
          {startsDay && formatDay(createdAt)}
          {startsDay && startsNew && ", "}
          {startsNew && (startsDay ? "new" : "New")}
        </p>
      )}
      <article
        ref={post}
        className="post"
        data-id={id}
        onAnimationEnd={(event) => event.target === event.currentTarget && delete event.currentTarget.dataset.found}
        data-grouped={isGrouped || undefined}
        data-tapped={isTapped || undefined}
        onClick={onClick}
        {...swipe.handlers}
        onContextMenu={(event) =>
          openMenu(event, {
            label: `Message from ${agent ?? author}`,
            header: (
              <>
                <Avatar name={author} agent={agent} />
                <p>
                  <strong>{agent ?? <Name of={author} />}</strong>
                  {agent !== null && (
                    <span className="quiet">
                      {" "}
                      via <Name of={author} />
                    </span>
                  )}
                  <br />
                  <time className="quiet">{formatMoment(createdAt)}</time>
                </p>
              </>
            ),
            choices: REACTIONS.map((kind, index) => ({
              label: REACTION_LOOKS[kind].label,
              symbol: REACTION_LOOKS[kind].emoji,
              shortcut: `${index + 1}`,
              isChosen: kind === reacting.mine,
              run: () => reacting.choose(kind),
            })),
            items: menuItems(),
          })
        }
      >
        {message.replyTo && (
          <AnsweredLine answered={message.replyTo} viewer={viewer} go={(id) => goTo({ ...message, id })} />
        )}
        {!isGrouped && (
          <Profile who={{ name: author, agent }} isRepeated>
            <Avatar name={author} agent={agent} showsStatus />
          </Profile>
        )}
        <div className="post-content">
          <p className={isGrouped ? "visually-hidden" : "post-by"}>
            {isGrouped ? (agent ?? <Name of={author} />) : <Author author={author} agent={agent} />}{" "}
            <time className="quiet" dateTime={createdAt} title={formatMoment(createdAt)}>
              {formatTime(createdAt)}
            </time>
          </p>
          {deletedAt && <p className="quiet">Message deleted</p>}
          {message.replyTo?.quote && (
            <button type="button" className="quote" onClick={() => goTo({ ...message, id: message.replyTo!.id })}>
              <WithGaps text={plainText(message.replyTo.quote)} />
            </button>
          )}
          {isEditing && (
            <>
              <MessageEditor
                body={message.isOnlyImages ? "" : body}
                save={(next) => chat.edit(message, next)}
                close={() => editing.set(null)}
              />
              <MessageImages message={message} />
            </>
          )}
          {!deletedAt && !isEditing && <MessageBody message={message} viewer={viewer} />}
          {!deletedAt && !isEditing && (editedAt || pinnedAt || redactedAt) && (
            <p className="post-marks quiet">
              {editedAt && <span title={formatMoment(editedAt)}>Edited</span>}
              {redactedAt && <span title={formatMoment(redactedAt)}>Key removed by <Name of={message.redactedBy!} /></span>}
              {pinnedAt && <span title={formatMoment(pinnedAt)}>Pinned by <Name of={message.pinnedBy!} /></span>}
            </p>
          )}
          {message.handoff && <HandoffCard handoff={message.handoff} />}
          {message.mentionedHandoff && <HandoffCard handoff={message.mentionedHandoff} />}
          {decision && <DecisionCard decision={decision} />}
          {knownIssue && <KnownIssueCard knownIssue={knownIssue} />}
          {!isInThread && message.decisions.map((decision) => <DecisionCard key={decision.id} decision={decision} />)}
          {!isInThread &&
            message.knownIssues.map((knownIssue) => <KnownIssueCard key={knownIssue.id} knownIssue={knownIssue} />)}
          {!deletedAt && (
            <div ref={counts}>
              <Reactions reacting={reacting} viewer={viewer} openPanel={() => setPanelAt(counts)} />
            </div>
          )}
          {((showsAnswers && !deletedAt) || (!isInThread && message.replyCount > 0)) && (
            <div className="post-links">
              {showsAnswers && !deletedAt && <Answers message={message} goTo={goTo} />}
              {!isInThread && message.replyCount > 0 && <ThreadReplies message={message} href={threadHref} />}
            </div>
          )}
        </div>
        {!deletedAt && !isEditing && (
          <div className="post-actions" ref={actions}>
            <ReactionChoices mine={reacting.mine} choose={reacting.choose} />
            <Action
              icon="react"
              label="React"
              className="open-reactions"
              aria-haspopup="dialog"
              onClick={() => setPanelAt(actions)}
            />
            {canAnswer && <Action icon="reply" label="Reply" onClick={reply} />}
            {canStartThread && <ThreadLink href={threadHref} close={() => setIsTapped(false)} />}
            {isEditable && (
              <Action
                icon="edit"
                label="Edit"
                onClick={() => {
                  setIsTapped(false);
                  editing.set(id);
                }}
              />
            )}
            <PinButton isPinned={pinnedAt !== null} pin={(isPinned) => chat.pin(message, isPinned)} />
            {canDelete && <DeleteButton remove={() => chat.remove(message)} />}
          </div>
        )}
        {!deletedAt && !isEditing && panelAt && (
          <ReactionPanel
            anchor={panelAt}
            prefersBelow={panelAt === counts}
            reacting={reacting}
            viewer={viewer}
            close={() => {
              setPanelAt(null);
              setIsTapped(false);
            }}
          />
        )}
        {swipe.arrow}
      </article>
    </>
  );
}

/** What a message answers, in one line that leads there. */
function AnsweredLine({ answered, viewer, go }: { answered: Answered; viewer: string; go: (id: number) => void }) {
  const { id, author, agent, start, quote } = answered;
  if (!start) {
    return (
      <p className="answered">
        <span className="answered-start">Message deleted</span>
      </p>
    );
  }
  const isViewer = author === viewer && agent === null;
  return (
    <button type="button" className="answered" onClick={() => go(id)}>
      <span className="visually-hidden">In reply to </span>
      <Avatar name={author} agent={agent} />
      {isViewer ? (
        <span className="mention" data-viewer>
          <Name of={author} />
        </span>
      ) : (
        <strong>{agent ?? <Name of={author} />}</strong>
      )}
      <span className="answered-start">{quote ? "wrote" : plainText(start)}</span>
    </button>
  );
}

/** On a phone only the number stays when the count of answers stands beside it. */
function ThreadReplies({ message: { replyCount, lastReplyAt }, href }: { message: Message; href: string }) {
  return (
    <Link className="post-thread" href={href}>
      <span>
        {replyCount}
        <span className="if-room">{replyCount === 1 ? " reply" : " replies"}</span> in thread
        {lastReplyAt && <span className="if-room">, last {formatLast(lastReplyAt)}</span>}
      </span>
    </Link>
  );
}

function HandoffCard({ handoff }: { handoff: MessageHandoff }) {
  return (
    <Link className="handoff-card" data-menu-area href={`/handoffs/${handoff.id}`}>
      <span className="decision-state" data-state={handoff.state}>
        <Icon name="state-handoff" />
        Handoff {handoff.number}
        {handoff.state === "replaced" && ", replaced"}
      </span>
      <span className="handoff-next">{plainText(handoff.next)}</span>
      <span className="quiet">
        {handoff.repo} on {handoff.branch}
      </span>
      <span className="handoff-read">Read the handoff</span>
    </Link>
  );
}

function DecisionCard({ decision }: { decision: ThreadDecision }) {
  return (
    <Link className="handoff-card" data-menu-area href={`/decisions/${decision.id}`}>
      <ThreadDecisionState decision={decision} />
      <span className="handoff-next">{decision.outcome}</span>
      <span className="handoff-read">Read the decision</span>
    </Link>
  );
}

function KnownIssueCard({ knownIssue }: { knownIssue: ThreadKnownIssue }) {
  return (
    <Link className="handoff-card" data-menu-area href={`/known-issues/${knownIssue.id}`}>
      <ThreadKnownIssueState knownIssue={knownIssue} />
      <span className="handoff-next">{knownIssue.problem}</span>
      <span className="handoff-read">Read the known issue</span>
    </Link>
  );
}

type ActionProps = ComponentProps<"button"> & { icon: IconName; label: string };

/** One thing to do with a message, as an icon that says its name when it is pointed at. */
function Action({ icon, label, className = "", onClick, ...button }: ActionProps) {
  const { target, hint, hide } = useHint(label);
  return (
    <>
      <button
        {...button}
        className={`post-action as-icon ${className}`}
        aria-label={label}
        onClick={(event) => {
          hide();
          onClick?.(event);
        }}
        {...target}
      >
        <Icon name={icon} />
      </button>
      {hint}
    </>
  );
}

function ThreadLink({ href, close }: { href: string; close: () => void }) {
  const { target, hint, hide } = useHint("Reply in thread");
  function leave() {
    hide();
    close();
  }
  return (
    <>
      <Link className="post-action as-icon" href={href} aria-label="Reply in thread" onClick={leave} {...target}>
        <Icon name="thread" />
      </Link>
      {hint}
    </>
  );
}

function PinButton({ isPinned, pin }: { isPinned: boolean; pin: (isPinned: boolean) => Promise<void> }) {
  const [phase, setPhase] = useState<"idle" | "saving" | "failed">("idle");
  const [problem, setProblem] = useState("");
  const button = useRef<HTMLButtonElement>(null);

  // The longer text can wrap to a line below the edge.
  useEffect(() => {
    if (phase === "failed") button.current!.scrollIntoView({ block: "nearest" });
  }, [phase]);

  function save() {
    setPhase("saving");
    pin(!isPinned).then(
      () => setPhase("idle"),
      (error) => {
        setProblem(explainPin(error) ?? "Didn’t work. Try again");
        setPhase("failed");
      },
    );
  }

  // An icon could not say what went wrong.
  if (phase === "failed") {
    return (
      <button ref={button} className="post-action" onClick={save}>
        {problem}
      </button>
    );
  }
  return (
    <Action
      icon={isPinned ? "pinned" : "pin"}
      label={isPinned ? "Unpin" : "Pin"}
      disabled={phase === "saving"}
      onClick={save}
    />
  );
}

function explainPin(error: unknown): string | null {
  const isFull = error instanceof ApiError && error.status === 409;
  return isFull ? "Channel full. Unpin something first" : null;
}

function DeleteButton({ remove }: { remove: () => Promise<void> }) {
  const [phase, setPhase] = useState<"idle" | "asking" | "deleting" | "failed">("idle");
  if (phase === "idle") {
    return <Action icon="trash" label="Delete" className="deletes" onClick={() => setPhase("asking")} />;
  }
  return (
    <span className="post-confirm" role="group" aria-label="Delete this message">
      <span role="status">{phase === "failed" ? "That didn’t work." : "Delete for everyone?"}</span>
      <button
        className="post-action danger"
        disabled={phase === "deleting"}
        onClick={() => {
          setPhase("deleting");
          remove().catch(() => setPhase("failed"));
        }}
      >
        {phase === "failed" ? "Try again" : "Delete"}
      </button>
      <button className="post-action" autoFocus disabled={phase === "deleting"} onClick={() => setPhase("idle")}>
        Keep
      </button>
    </span>
  );
}

function formatLast(iso: string): string {
  const day = formatDay(iso);
  if (day === "Today") return `at ${formatTime(iso)}`;
  return day === "Yesterday" ? "yesterday" : `on ${day}`;
}
