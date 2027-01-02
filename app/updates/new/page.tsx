"use client";

import { useRouter } from "next/navigation";
import { postUpdate } from "../../_lib/api.ts";
import { BackLink } from "../../_ui/back-link.tsx";
import { PageTitle } from "../../_ui/page-title.tsx";
import { UpdateForm } from "../update-form.tsx";

const EMPTY = { kind: "added", title: "", summary: "", repo: "", links: [] } as const;

export default function PostPage() {
  const router = useRouter();
  return (
    <div className="stack">
      <PageTitle>Post an update</PageTitle>
      <BackLink href="/updates">All updates</BackLink>
      <div>
        <h1>Post an update</h1>
        <p className="quiet">For something the team will notice, such as a finished feature or a fixed issue.</p>
      </div>
      <UpdateForm
        start={{ ...EMPTY, links: [] }}
        save={async (draft) => {
          await postUpdate(draft);
          router.replace("/updates");
        }}
        actions={(isSaving) => (
          <button className="button primary" disabled={isSaving}>
            {isSaving ? "Posting…" : "Post update"}
          </button>
        )}
      />
    </div>
  );
}
