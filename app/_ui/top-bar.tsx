"use client";

import Link from "next/link";
import { getJson } from "../_lib/api.ts";
import { useApi } from "../_lib/use-api.ts";
import { Avatar } from "./avatar.tsx";

const loadMe = (signal: AbortSignal) => getJson<{ name: string }>("/me", signal);

export function TopBar() {
  const me = useApi(loadMe);
  return (
    <header className="top-bar column">
      <Link className="wordmark" href="/">
        turf-shed
      </Link>
      {me.status === "ready" && (
        <span className="me">
          <span className="me-name">{me.data.name}</span>
          <Avatar name={me.data.name} />
        </span>
      )}
    </header>
  );
}
