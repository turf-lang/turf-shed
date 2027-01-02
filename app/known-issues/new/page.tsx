"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useState } from "react";
import type { KnownIssue } from "../../../src/known-issue.ts";
import type { Message as ChatMessage } from "../../../src/message.ts";
import { ApiError, createKnownIssue, getJson } from "../../_lib/api.ts";
import { type ChannelNames, findChannel } from "../../_lib/channels.ts";
import { loadOpenIssues } from "../../_lib/load-known-issues.ts";
import { type ApiState, useApi } from "../../_lib/use-api.ts";
import { BackLink } from "../../_ui/back-link.tsx";
import { ChannelField } from "../../_ui/channel-field.tsx";
import Link from "../../_ui/link.tsx";
import { LoadResult } from "../../_ui/load-result.tsx";
import { Message } from "../../_ui/message.tsx";
import { PageTitle } from "../../_ui/page-title.tsx";
import { ThreadPreview } from "../../_ui/thread-summary.tsx";
import { useViewer } from "../../_ui/viewer.tsx";
import { KnownIssueForm } from "../known-issue-form.tsx";

const DEFAULT_CHANNEL = "known-issues";
const EMPTY = { repo: "", github: "", problem: "", symptoms: "", workaround: "" };

type Source = { thread: ChatMessage | null; open: KnownIssue[] };

/** The address is not known yet when the page is built. */
export default function AddPage() {
  return (
    <Suspense fallback={<LoadResult result={{ status: "loading" }}>{() => null}</LoadResult>}>
      <AddFromAddress />
    </Suspense>
  );
}

/** The address can name a `channel` and a `thread` in it. */
function AddFromAddress() {
  const params = useSearchParams();
  const channel = params.get("channel");
  const thread = channel === null ? null : params.get("thread");
  const { channels } = useViewer();

  const source = useApi(
    useCallback(
      async (signal): Promise<Source> => {
        const [found, open] = await Promise.all([
          thread === null
            ? null
            : getJson<{ message: ChatMessage }>(
                `/channels/${encodeURIComponent(channel!)}/messages?${new URLSearchParams({ thread })}`,
                signal,
              ),
          loadOpenIssues(signal),
        ]);
        return { thread: found?.message ?? null, open };
      },
      [channel, thread],
    ),
  );

  const result: ApiState<Source> = source.status === "ready" && channels.length === 0 ? { status: "loading" } : source;
  return (
    <LoadResult result={result} missing={<MissingSource />}>
      {(source) => <Add {...source} startChannel={channel} channels={channels} />}
    </LoadResult>
  );
}

function Add({ thread, open, startChannel, channels }: Source & { startChannel: string | null; channels: ChannelNames[] }) {
  const router = useRouter();
  const [channel, setChannel] = useState(
    () => (findChannel(channels, startChannel) ?? findChannel(channels, DEFAULT_CHANNEL) ?? channels[0]!).name,
  );
  return (
    <div className="stack">
      <PageTitle>Add a known issue</PageTitle>
      <BackLink href="/known-issues">All known issues</BackLink>
      <div>
        <h1>Add a known issue</h1>
        <p className="quiet">For a problem that’s hard to fix, or that affects where the project goes. Other bugs belong on GitHub.</p>
      </div>
      <KnownIssueForm
        start={EMPTY}
        open={open}
        save={async (draft) => {
          const { id } = await createKnownIssue(thread?.channel ?? channel, thread ? { ...draft, thread: thread.id } : draft);
          router.replace(`/known-issues/${id}`);
        }}
        explain={(error) =>
          error instanceof ApiError && error.status === 404 ? "Not saved: that channel or thread is gone." : null
        }
        actions={(isSaving, isDuplicate) => (
          <button className="button primary" disabled={isSaving}>
            {isDuplicate ? "Add it separately" : "Add known issue"}
          </button>
        )}
      >
        {thread ? (
          <ThreadPreview thread={thread} />
        ) : (
          <ChannelField channel={channel} setChannel={setChannel} channels={channels} />
        )}
      </KnownIssueForm>
    </div>
  );
}

function MissingSource() {
  return (
    <Message title="Nothing here">
      <p className="quiet">The link leads to a thread that doesn’t exist.</p>
      <Link className="button primary" href="/known-issues/new">
        Start from scratch
      </Link>
    </Message>
  );
}
