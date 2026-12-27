import { Albert_Sans, Gabarito } from "next/font/google";
import localFont from "next/font/local";
import "./commit-mono.css";

const text = Albert_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-text" });
const heading = Gabarito({ subsets: ["latin", "latin-ext"], variable: "--font-heading" });

// The font also draws digits, for keycap emoji. The range keeps it away from ordinary text, and unloaded until needed.
const emoji = localFont({
  src: "./twemoji.woff2",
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

/** Belongs on the `html` element. */
export const FONT_CLASSES = [text, heading, emoji].map((font) => font.variable).join(" ");
