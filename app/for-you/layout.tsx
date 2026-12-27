import type { ReactNode } from "react";
import { PageFrame } from "../_ui/page-frame.tsx";

export default function ForYouLayout({ children }: { children: ReactNode }) {
  return <PageFrame title="For you">{children}</PageFrame>;
}
