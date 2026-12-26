import type { ReactNode } from "react";

export function Message({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="sheet message">
      <title>{`${title} | Shed`}</title>
      <h1>{title}</h1>
      {children}
    </div>
  );
}
