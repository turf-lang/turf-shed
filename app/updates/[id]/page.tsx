"use client";

import { useParams, useRouter } from "next/navigation";
import { useCallback } from "react";
import { loadUpdate } from "../../_lib/load-updates.ts";
import { useLiveApi } from "../../_lib/use-news.ts";
import { BackLink } from "../../_ui/back-link.tsx";
import { RemoveKeyButton } from "../../_ui/leak-box.tsx";
import Link from "../../_ui/link.tsx";
import { LoadResult } from "../../_ui/load-result.tsx";
import { Message } from "../../_ui/message.tsx";
import { PageTitle } from "../../_ui/page-title.tsx";
import { UpdateCard } from "../update-card.tsx";

export default function UpdatePage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const load = useCallback((signal: AbortSignal) => loadUpdate(decodeURIComponent(id), signal), [id]);
  const result = useLiveApi("updates", load);
  return (
    <LoadResult result={result} missing={<MissingUpdate />}>
      {(update) => (
        <div className="stack">
          <PageTitle>{`Update ${update.id}`}</PageTitle>
          <BackLink href="/updates">All updates</BackLink>
          <div className="sheet">
            <UpdateCard key={update.id} update={update} Heading="h1" onDeleted={() => router.replace("/updates")} />
          </div>
          <RemoveKeyButton />
        </div>
      )}
    </LoadResult>
  );
}

function MissingUpdate() {
  return (
    <Message title="Nothing here">
      <p className="quiet">There’s no update with this number. It may have been deleted.</p>
      <Link className="button primary" href="/updates">
        All updates
      </Link>
    </Message>
  );
}
