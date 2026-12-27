import type { ReactNode } from "react";
import { PageFrame } from "../_ui/page-frame.tsx";

export default function HandoffsLayout({ children }: { children: ReactNode }) {
  return <PageFrame title="Handoffs">{children}</PageFrame>;
}
