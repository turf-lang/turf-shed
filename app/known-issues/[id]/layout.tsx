import type { ReactNode } from "react";
import { STAND_INS } from "../../../src/stand-ins.ts";

export const generateStaticParams = () => [{ id: STAND_INS.id }];

export default function KnownIssueLayout({ children }: { children: ReactNode }) {
  return children;
}
