"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import Link from "../_ui/link.tsx";
import { PageFrame } from "../_ui/page-frame.tsx";

export default function KnownIssuesLayout({ children }: { children: ReactNode }) {
  const isList = usePathname() === "/known-issues";
  const add = (
    <Link className="button primary pane-end" href="/known-issues/new">
      Add
    </Link>
  );
  return (
    <PageFrame title="Known issues" action={isList && add}>
      {children}
    </PageFrame>
  );
}
