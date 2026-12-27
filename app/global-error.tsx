"use client";

import { FONT_CLASSES } from "./_fonts/fonts.ts";
import { CrashMessage } from "./_ui/crash.tsx";
import "./globals.css";

/** Takes the place of the whole layout when the frame around the pages crashes. */
export default function GlobalErrorPage() {
  return (
    <html lang="en" className={FONT_CLASSES}>
      <body>
        <main className="column">
          <CrashMessage retry={() => location.reload()} />
        </main>
      </body>
    </html>
  );
}
