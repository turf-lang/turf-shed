import type { Viewport } from "next";
import { Albert_Sans, Gabarito } from "next/font/google";
import localFont from "next/font/local";
import { headers } from "next/headers";
import type { ReactNode } from "react";
import "./_fonts/commit-mono.css";
import { PREFERENCES_SCRIPT } from "./_lib/preferences.ts";
import { AppShell } from "./_ui/app-shell.tsx";
import "./globals.css";

const text = Albert_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-text" });
const heading = Gabarito({ subsets: ["latin", "latin-ext"], variable: "--font-heading" });

// The font also draws digits, for keycap emoji. The range keeps it away from ordinary text, and unloaded until needed.
const emoji = localFont({
  src: "./_fonts/twemoji.woff2",
  variable: "--font-emoji",
  preload: false,
  adjustFontFallback: false,
  declarations: [
    {
      prop: "unicode-range",
      value:
        "U+200D, U+20E3, U+231A-231B, U+23E9-23F3, U+25FD-25FE, U+2600-27BF, U+2934-2935, U+2B05-2B07, U+2B1B-2B1C, U+2B50, U+2B55, U+FE0F, U+1F000-1FAFF, U+E0020-E007F",
    },
  ],
});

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
      className={[text, heading, emoji].map((font) => font.variable).join(" ")}
      // The script below changes this element before React sees it.
      suppressHydrationWarning
    >
      <head>
        {/* A browser hides the nonce from scripts, so React would see a difference here. */}
        <script nonce={nonce} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: PREFERENCES_SCRIPT }} />
      </head>
      <body>
        <AppShell>{children}</AppShell>
      </body>
    </html>
  );
}
