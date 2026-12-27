import type { ReactNode } from "react";
import { PageTitle } from "./page-title.tsx";

export function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="sheet message">
      <PageTitle>{title}</PageTitle>
      <h1>{title}</h1>
      {children}
    </div>
  );
}
