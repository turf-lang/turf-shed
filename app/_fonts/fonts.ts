import { Albert_Sans, Atkinson_Hyperlegible_Next, Gabarito, Geist_Mono, Inter, JetBrains_Mono } from "next/font/google";
import localFont from "next/font/local";
import "./commit-mono.css";

const text = Albert_Sans({ subsets: ["latin", "latin-ext"], variable: "--font-text" });
const heading = Gabarito({ subsets: ["latin", "latin-ext"], variable: "--font-heading" });

// A browser loads each of these only once it shows it: when a member chooses it, or in the settings.
const inter = Inter({ subsets: ["latin", "latin-ext"], variable: "--font-inter", preload: false });
const atkinson = Atkinson_Hyperlegible_Next({
  subsets: ["latin", "latin-ext"],
  variable: "--font-atkinson",
  preload: false,
  // Next.js does not know the size of its letters, and would warn about it with every build.
  adjustFontFallback: false,
});
const jetbrains = JetBrains_Mono({ subsets: ["latin", "latin-ext"], variable: "--font-jetbrains", preload: false });
const geist = Geist_Mono({ subsets: ["latin", "latin-ext"], variable: "--font-geist", preload: false });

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
export const FONT_CLASSES = [text, heading, inter, atkinson, jetbrains, geist, emoji].map((font) => font.variable).join(" ");
