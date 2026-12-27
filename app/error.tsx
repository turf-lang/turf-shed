"use client";

import { CrashMessage } from "./_ui/crash.tsx";
import { PageFrame } from "./_ui/page-frame.tsx";

export default function ErrorPage({ retry }: { retry: () => void }) {
  return (
    <PageFrame title="Shed">
      <CrashMessage retry={retry} />
    </PageFrame>
  );
}
