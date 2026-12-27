"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { lastChannel } from "./_lib/last-channel.ts";
import { PageTitle } from "./_ui/page-title.tsx";

export default function HomePage() {
  const router = useRouter();
  useEffect(() => router.replace(`/channels/${lastChannel()}`), [router]);
  return <PageTitle />;
}
