"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useCallback, useId, useState } from "react";
import type { Message as ChatMessage } from "../../../src/message.ts";
import { ApiError, createDecision, getJson } from "../../_lib/api.ts";
import { threadSubject } from "../../_lib/decisions.ts";
import { loadDecision } from "../../_lib/load-decisions.ts";
import { plainText } from "../../_lib/notes.ts";
import { type ApiState, useApi } from "../../_lib/use-api.ts";
import { BackLink } from "../../_ui/back-link.tsx";
import Link from "../../_ui/link.tsx";
import { LoadResult } from "../../_ui/load-result.tsx";
import { Message } from "../../_ui/message.tsx";
import { PageTitle } from "../../_ui/page-title.tsx";
import { useViewer } from "../../_ui/viewer.tsx";
import { DecisionForm, Select } from "../decision-form.tsx";

const DEFAULT_CHANNEL = "decisions";

type Source = { thread: ChatMessage | null; replaced: { id: number; outcome: string } | null };

/** The address can name a `channel`, a `thread` in it, and the decision this one `replaces`. */
export default function ProposePage() {
  const params = useSearchParams();
  const channel = params.get("channel");
  const thread = channel === null ? null : params.get("thread");
  const replaces = params.get("replaces");
  const viewer = useViewer();

  const source = useApi(
    useCallback(
      async (signal): Promise<Source> => {
        const [found, older] = await Promise.all([
          thread === null
            ? null
            : getJson<{ message: ChatMessage }>(
                `/channels/${encodeURIComponent(channel!)}/messages?${new URLSearchParams({ thread })}`,
                signal,
              ),
          replaces === null ? null : loadDecision(replaces, signal),
        ]);
        return { thread: found?.message ?? null, replaced: older?.decision ?? null };
      },
      [channel, thread, replaces],
    ),
  );

  const isWaiting = viewer.name === null || viewer.channels.length === 0;
  const result: ApiState<Source> = source.status === "ready" && isWaiting ? { status: "loading" } : source;
  return (
    <LoadResult result={result} missing={<MissingSource />}>
      {(source) => <Propose {...source} startChannel={channel} viewer={viewer.name!} channels={viewer.channels} />}
    </LoadResult>
  );
}

type ProposeProps = Source & { startChannel: string | null; viewer: string; channels: string[] };

function Propose({ thread, replaced, startChannel, viewer, channels }: ProposeProps) {
  const router = useRouter();
  const { refresh } = useViewer();
  const channelId = useId();
  const [channel, setChannel] = useState(
    () => [startChannel, DEFAULT_CHANNEL].find((name) => name !== null && channels.includes(name)) ?? channels[0]!,
  );
  return (
    <div className="stack">
      <PageTitle>Propose a decision</PageTitle>
      <BackLink href="/decisions">All decisions</BackLink>
      <h1>{replaced ? `Replace decision ${replaced.id}` : "Propose a decision"}</h1>
      <DecisionForm
        start={{ outcome: "", reason: "", owner: viewer, replaces: replaced?.id ?? null }}
        replaced={replaced}
        save={async (draft, submitter) => {
          const input = thread ? { ...draft, thread: thread.id } : draft;
          const { id } = await createDecision(thread?.channel ?? channel, input, submitter === "decided");
          refresh();
          router.replace(`/decisions/${id}`);
        }}
        explain={(error) =>
          error instanceof ApiError && error.status === 404 ? "Not saved: that channel or thread is gone." : null
        }
        actions={(isSaving) => (
          <>
            <button className="button primary" value="proposed" disabled={isSaving}>
              Propose it
            </button>
            <button className="button" value="decided" disabled={isSaving}>
              It’s already agreed: mark as decided
            </button>
          </>
        )}
      >
        {thread ? (
          <ThreadPreview thread={thread} />
        ) : (
          <div className="field">
            <label htmlFor={channelId}>Where should it be discussed?</label>
            <Select
              id={channelId}
              value={channel}
              onChange={setChannel}
              options={channels.map((name) => [name, `#${name}`])}
              describedBy={`${channelId}-hint`}
            />
            <p id={`${channelId}-hint`} className="quiet">
              This starts a thread there.
            </p>
          </div>
        )}
      </DecisionForm>
    </div>
  );
}

function ThreadPreview({ thread }: { thread: ChatMessage }) {
  return (
    <div className="decision-source">
      <span className="quiet">
        From a thread in #{thread.channel}, started by {thread.agent ?? thread.author}
      </span>
      {threadSubject(thread) && <p>{plainText(thread.body)}</p>}
    </div>
  );
}

function MissingSource() {
  return (
    <Message title="Nothing here">
      <p className="quiet">The link leads to a thread or a decision that doesn’t exist.</p>
      <Link className="button primary" href="/decisions/new">
        Start from scratch
      </Link>
    </Message>
  );
}
