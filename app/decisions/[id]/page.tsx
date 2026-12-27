"use client";

import { useParams } from "next/navigation";
import { useCallback } from "react";
import { loadDecision } from "../../_lib/load-decisions.ts";
import { useApi } from "../../_lib/use-api.ts";
import Link from "../../_ui/link.tsx";
import { LoadResult } from "../../_ui/load-result.tsx";
import { Message } from "../../_ui/message.tsx";
import { DecisionView } from "./decision-view.tsx";

export default function DecisionPage() {
  const { id } = useParams<{ id: string }>();
  const result = useApi(useCallback((signal) => loadDecision(decodeURIComponent(id), signal), [id]));
  return (
    <LoadResult result={result} missing={<MissingDecision />}>
      {(loaded) => <DecisionView key={id} loaded={loaded} />}
    </LoadResult>
  );
}

function MissingDecision() {
  return (
    <Message title="Nothing here">
      <p className="quiet">There’s no decision with this number.</p>
      <Link className="button primary" href="/decisions">
        All decisions
      </Link>
    </Message>
  );
}
