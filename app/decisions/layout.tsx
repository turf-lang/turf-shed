"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import Link from "../_ui/link.tsx";
import { PageFrame } from "../_ui/page-frame.tsx";

export default function DecisionsLayout({ children }: { children: ReactNode }) {
  const isList = usePathname() === "/decisions";
  const propose = (
    <Link className="button primary pane-end" href="/decisions/new">
      Propose
    </Link>
  );
  return (
    <PageFrame title="Decisions" action={isList && propose}>
      {children}
    </PageFrame>
  );
}
