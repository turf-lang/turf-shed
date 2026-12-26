"use client";

import Link from "next/link";
import { getJson } from "../_lib/api.ts";
import { useApi } from "../_lib/use-api.ts";
import { Avatar } from "./avatar.tsx";
import { Wordmark } from "./wordmark.tsx";

const loadMe = (signal: AbortSignal) => getJson<{ name: string }>("/me", signal);

export function TopBar() {
  const me = useApi(loadMe);
  return (
    <header className="top-bar column">
      <nav className="top-links" aria-label="Main">
        <Wordmark />
        <Link href="/">Channels</Link>
        <Link href="/handoffs">Handoffs</Link>
      </nav>
      {me.status === "ready" && (
        <span className="me">
          <span className="me-name">{me.data.name}</span>
          <Avatar name={me.data.name} />
        </span>
      )}
    </header>
  );
}
