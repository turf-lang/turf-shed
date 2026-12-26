import type { Viewport } from "next";
import { Albert_Sans, Gabarito, JetBrains_Mono } from "next/font/google";
import localFont from "next/font/local";
import type { ReactNode } from "react";
import "./globals.css";

const text = Albert_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-text" });
const heading = Gabarito({ subsets: ["latin", "latin-ext"], variable: "--font-heading" });
const mono = JetBrains_Mono({ subsets: ["latin", "latin-ext"], variable: "--font-mono", preload: false });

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
    { media: "(prefers-color-scheme: light)", color: "#f1f3f7" },
    { media: "(prefers-color-scheme: dark)", color: "#14161c" },
  ],
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={[text, heading, mono, emoji].map((font) => font.variable).join(" ")}>
      <body>{children}</body>
    </html>
  );
}
