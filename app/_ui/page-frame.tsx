import type { ReactNode } from "react";
import { Chevron } from "./chevron.tsx";
import Link from "./link.tsx";

export function PageFrame({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <div className="page">
      <header className="pane-header">
        <Link className="icon-button pane-back" href="/channels" aria-label="All channels">
          <Chevron direction="left" />
        </Link>
        <p className="pane-title">{title}</p>
        {action}
      </header>
      <main className="column">{children}</main>
    </div>
  );
}
