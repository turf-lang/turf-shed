import type { MouseEvent, ReactNode } from "react";
import { signOut } from "../_lib/device.ts";

export function SignOut({ children }: { children: ReactNode }) {
  function leave(event: MouseEvent) {
    event.preventDefault();
    void signOut();
  }
  return (
    <a className="button" href="/cdn-cgi/access/logout" onClick={leave}>
      {children}
    </a>
  );
}
