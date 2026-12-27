"use client";

import { useParams } from "next/navigation";
import { useCallback, useState } from "react";
import { branchHistory } from "../../_lib/history.ts";
import { type LoadedHandoff, loadHandoff } from "../../_lib/load-handoff.ts";
import { useApi } from "../../_lib/use-api.ts";
import { useNews } from "../../_lib/use-news.ts";
import { BackLink } from "../../_ui/back-link.tsx";
import { HandoffSection } from "../../_ui/handoff-list.tsx";
import { HandoffSheet } from "../../_ui/handoff-sheet.tsx";
import { RemoveKeyButton } from "../../_ui/leak-box.tsx";
import Link from "../../_ui/link.tsx";
import { LoadResult } from "../../_ui/load-result.tsx";
import { DraftReview } from "./draft-review.tsx";

export default function HandoffPage() {
  const { id } = useParams<{ id: string }>();
  const result = useApi(useCallback((signal) => loadHandoff(decodeURIComponent(id), signal), [id]));
  return (
    <LoadResult result={result}>
      {(loaded) =>
        loaded.handoff.state === "draft" ? (
          <DraftReview key={id} loaded={loaded} renderPublished={(latest) => <PublishedHandoff loaded={latest} />} />
        ) : (
          <PublishedHandoff key={id} loaded={loaded} />
        )
      }
    </LoadResult>
  );
}

/** Never changes itself, but a newer one can replace it. */
function PublishedHandoff({ loaded }: { loaded: LoadedHandoff }) {
  const [{ handoff, sameBranch }, setShown] = useState(loaded);
  useNews("handoffs", async (signal) => {
    const latest = await loadHandoff(handoff.id, signal);
    if (!signal.aborted) setShown(latest);
  });
  const { current, earlier } = branchHistory(handoff, sameBranch);
  return (
    <>
      <div className="stack">
        <BackLink />
        {handoff.state === "replaced" && (
          <p className="note">
            <strong>This handoff has been replaced.</strong>{" "}
            {current && <Link href={`/handoffs/${current.id}`}>Read the current one</Link>}
          </p>
        )}
        <HandoffSheet handoff={handoff} />
        <RemoveKeyButton />
      </div>
      <HandoffSection title="Earlier on this branch" handoffs={earlier} />
    </>
  );
}
