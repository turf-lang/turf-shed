"use client";

import { useParams } from "next/navigation";
import { useCallback } from "react";
import { loadKnownIssue } from "../../_lib/load-known-issues.ts";
import { useApi } from "../../_lib/use-api.ts";
import Link from "../../_ui/link.tsx";
import { LoadResult } from "../../_ui/load-result.tsx";
import { Message } from "../../_ui/message.tsx";
import { KnownIssueView } from "./known-issue-view.tsx";

export default function KnownIssuePage() {
  const { id } = useParams<{ id: string }>();
  const result = useApi(useCallback((signal) => loadKnownIssue(decodeURIComponent(id), signal), [id]));
  return (
    <LoadResult result={result} missing={<MissingKnownIssue />}>
      {(loaded) => <KnownIssueView key={id} loaded={loaded} />}
    </LoadResult>
  );
}

function MissingKnownIssue() {
  return (
    <Message title="Nothing here">
      <p className="quiet">There’s no known issue with this number.</p>
      <Link className="button primary" href="/known-issues">
        All known issues
      </Link>
    </Message>
  );
}
