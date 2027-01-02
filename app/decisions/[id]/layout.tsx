import type { ReactNode } from "react";
import { STAND_INS } from "../../../src/stand-ins.ts";

export const generateStaticParams = () => [{ id: STAND_INS.id }];

export default function DecisionLayout({ children }: { children: ReactNode }) {
  return children;
}
