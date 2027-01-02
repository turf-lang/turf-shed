"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import Link from "../_ui/link.tsx";
import { PageFrame } from "../_ui/page-frame.tsx";

export default function UpdatesLayout({ children }: { children: ReactNode }) {
  const isList = usePathname() === "/updates";
  const post = (
    <Link className="button primary pane-end" href="/updates/new">
      Post
    </Link>
  );
  return (
    <PageFrame title="Updates" action={isList && post}>
      {children}
    </PageFrame>
  );
}
