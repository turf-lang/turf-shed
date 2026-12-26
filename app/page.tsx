"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { lastChannel } from "./_lib/last-channel.ts";

export default function HomePage() {
  const router = useRouter();
  useEffect(() => router.replace(`/channels/${lastChannel()}`), [router]);
  return <title>Shed</title>;
}
