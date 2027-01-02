"use client";

import { useEffect, useRef } from "react";
import { type Update, UPDATE_LIST_LIMIT } from "../../src/update.ts";
import { markUpdatesRead } from "../_lib/api.ts";
import { loadUpdates } from "../_lib/load-updates.ts";
import { groupByDay } from "../_lib/updates.ts";
import { useLiveApi } from "../_lib/use-news.ts";
import { LoadResult } from "../_ui/load-result.tsx";
import { Message } from "../_ui/message.tsx";
import { PageTitle } from "../_ui/page-title.tsx";
import { useViewer } from "../_ui/viewer.tsx";
import { UpdateCard } from "./update-card.tsx";

export default function UpdatesPage() {
  const result = useLiveApi("updates", loadUpdates);
  return <LoadResult result={result}>{(updates) => <Content updates={updates} />}</LoadResult>;
}

function Content({ updates }: { updates: Update[] }) {
  useMarkRead(updates[0]?.id);
  return (
    <>
      <PageTitle>Updates</PageTitle>
      {updates.length === 0 ? (
        <NothingYet />
      ) : (
        <section className="stack">
          <h1>Latest</h1>
          {groupByDay(updates).map(({ day, updates }) => (
            <div className="sheet" key={day}>
              <h2 className="sheet-title">{day}</h2>
              <ul className="updates">
                {updates.map((update) => (
                  <li key={update.id}>
                    <UpdateCard update={update} Heading="h3" />
                  </li>
                ))}
              </ul>
            </div>
          ))}
          {updates.length === UPDATE_LIST_LIMIT && (
            <p className="quiet">Showing the {UPDATE_LIST_LIMIT} most recent. Find… reaches the older ones.</p>
          )}
        </section>
      )}
    </>
  );
}

/** Takes the count out of the sidebar once the newest one is on a screen that someone can see. */
function useMarkRead(newest: number | undefined) {
  const { refresh } = useViewer();
  const marked = useRef(0);
  useEffect(() => {
    if (newest === undefined) return;
    function mark() {
      if (document.visibilityState !== "visible" || marked.current === newest) return;
      marked.current = newest!;
      markUpdatesRead(newest!).then(refresh, () => void (marked.current = 0));
    }
    mark();
    document.addEventListener("visibilitychange", mark);
    return () => document.removeEventListener("visibilitychange", mark);
  }, [newest, refresh]);
}

function NothingYet() {
  return (
    <Message title="No updates yet">
      <p>When a feature or a fix is done, tell your agent:</p>
      <p className="say">Post an update about this</p>
      <p className="quiet">Or post one yourself. The whole team sees it here.</p>
    </Message>
  );
}
