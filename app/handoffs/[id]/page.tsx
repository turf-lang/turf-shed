"use client";

import { useParams } from "next/navigation";
import { useCallback } from "react";
import { branchHistory } from "../../_lib/history.ts";
import { type LoadedHandoff, loadHandoff } from "../../_lib/load-handoff.ts";
import { useApi } from "../../_lib/use-api.ts";
import { BackLink } from "../../_ui/back-link.tsx";
import { HandoffSection } from "../../_ui/handoff-list.tsx";
import { HandoffSheet } from "../../_ui/handoff-sheet.tsx";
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
          <DraftReview key={id} loaded={loaded} renderPublished={(latest) => <PublishedHandoff {...latest} />} />
        ) : (
          <PublishedHandoff {...loaded} />
        )
      }
    </LoadResult>
  );
}

function PublishedHandoff({ handoff, sameBranch }: LoadedHandoff) {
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
      </div>
      <HandoffSection title="Earlier on this branch" handoffs={earlier} />
    </>
  );
}
