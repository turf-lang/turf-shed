import type { Viewport } from "next";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import { FONT_CLASSES } from "./_fonts/fonts.ts";
import { PREFERENCES_SCRIPT } from "./_lib/preferences.ts";
import { AppShell } from "./_ui/app-shell.tsx";
import "./globals.css";
import "./themes.css";

export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#1a221c" },
  ],
};

export default async function RootLayout({ children }: { children: ReactNode }) {
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  return (
    <html
      lang="en"
      className={FONT_CLASSES}
      // The script below changes this element before React sees it.
      suppressHydrationWarning
    >
      <head>
        {/* Without the login, Cloudflare Access would answer with its sign-in page. */}
        <link rel="manifest" href="/manifest.webmanifest" crossOrigin="use-credentials" />
        {/* A browser hides the nonce from scripts, so React would see a difference here. */}
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: PREFERENCES_SCRIPT }} />
      </head>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
