"use client";

import { catchError } from "next/error";
import Link from "./link.tsx";
import { Message } from "./message.tsx";

export function CrashMessage({ retry }: { retry: () => void }) {
  return (
    <Message title="Something went wrong here">
      <p className="quiet">Try again. If it keeps happening, tell the person who runs Shed what you had open.</p>
      <button className="button primary" onClick={retry}>
        Try again
      </button>
    </Message>
  );
}

/** Keeps a crash in one pane of the chat away from the sidebar and the other pane. */
export const CrashGuard = catchError(({ title, className }: { title: string; className: string }, { retry }) => (
  <section className={`pane ${className}`} aria-label={title}>
    <header className="pane-header">
      <p className="pane-title">{title}</p>
      <Link className="button pane-end" href="/channels">
        All channels
      </Link>
    </header>
    <div className="column">
      <CrashMessage retry={retry} />
    </div>
  </section>
));
