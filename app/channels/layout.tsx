import type { ReactNode } from "react";
import { ChatShell } from "./chat-shell.tsx";

// The shell reads the address itself, so moving between channels and threads keeps what is already loaded.
export default function ChannelsLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <ChatShell />
      {children}
    </>
  );
}
