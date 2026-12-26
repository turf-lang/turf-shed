import type { ReactNode } from "react";
import { TopBar } from "./top-bar.tsx";

export function PageFrame({ children }: { children: ReactNode }) {
  return (
    <>
      <TopBar />
      <main className="column">{children}</main>
    </>
  );
}
