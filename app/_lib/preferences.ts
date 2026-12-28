export const OWN_PALETTES = ["turf", "black", "slate", "lagoon", "dusk", "plum", "midnight", "moss", "orchid", "paper"] as const;
export const EDITOR_PALETTES = [
  "tokyo-night",
  "github",
  "gruvbox",
  "catppuccin",
  "one",
  "nord",
  "rose-pine",
  "solarized",
] as const;

const OPTIONS = {
  palette: [...OWN_PALETTES, ...EDITOR_PALETTES],
  appearance: ["system", "light", "dark"],
  sidebar: ["shown", "hidden"],
  textFont: ["albert", "inter", "atkinson", "device", "named"],
  /** "text" is whatever the text has. */
  headingFont: ["gabarito", "text", "inter", "atkinson", "device", "named"],
  codeFont: ["commit", "jetbrains", "geist", "named"],
  textSize: ["normal", "small", "large"],
  spacing: ["roomy", "compact"],
  /** How many hours the clock has. */
  clock: ["device", "12", "24"],
} as const;

type Choices = { -readonly [K in keyof typeof OPTIONS]: (typeof OPTIONS)[K][number] };
export type Palette = Choices["palette"];
export type TextFont = Choices["textFont"];
export type HeadingFont = Choices["headingFont"];
export type CodeFont = Choices["codeFont"];

export type Preferences = Choices & {
  /** The font that a member named, which counts only while `textFont` is "named". */
  textFontName: string;
  headingFontName: string;
  codeFontName: string;
  enterSends: boolean;
  /** Whether the member chose, so that "For you" does not offer notifications again. */
  hidesOffer: boolean;
};

export const KEY = "preferences";
export const MAX_FONT_NAME = 80;

/** Anything missing or unknown in what was saved falls back to its default, which is the first option. */
export function parsePreferences(saved: string | null): Preferences {
  let value: Partial<Record<keyof Preferences, unknown>> | null = null;
  try {
    value = JSON.parse(saved ?? "null");
  } catch {}
  const choices = Object.entries(OPTIONS).map(([name, options]) => {
    const known: readonly unknown[] = options;
    const chosen = value?.[name as keyof Choices];
    return [name, known.includes(chosen) ? chosen : options[0]];
  });
  return {
    ...(Object.fromEntries(choices) as Choices),
    textFontName: cleanFontName(value?.textFontName),
    headingFontName: cleanFontName(value?.headingFontName),
    codeFontName: cleanFontName(value?.codeFontName),
    enterSends: value?.enterSends !== false,
    hidesOffer: value?.hidesOffer === true,
  };
}

export const DEFAULTS = parsePreferences(null);

let current: Preferences | null = null;

export function readPreferences(): Preferences {
  if (current) return current;
  try {
    current = parsePreferences(localStorage.getItem(KEY));
  } catch {
    current = DEFAULTS;
  }
  return current;
}

/** Holds them for this page. `savePreferences` also keeps them for the next one. */
export function holdPreferences(next: Preferences) {
  current = next;
}

/** Without what could end the name in a style. */
export function cleanFontName(name: unknown): string {
  return typeof name === "string" ? name.replace(/["\\\0-\x1f\x7f]/g, "").trim().slice(0, MAX_FONT_NAME) : "";
}

type Styled = { dataset: Record<string, string | undefined>; style: { setProperty: (name: string, value: string) => void } };

/** The CSS variable that holds each named font. */
const NAMED_FONTS = { textFontName: "--named-text", headingFontName: "--named-heading", codeFontName: "--named-code" } as const;

/** What the styles read from the `html` element: a data attribute for each choice, and the named fonts as CSS variables. */
export function showPreferences(html: Styled, preferences: Preferences) {
  for (const name of Object.keys(OPTIONS) as (keyof Choices)[]) html.dataset[name] = preferences[name];
  for (const [name, variable] of Object.entries(NAMED_FONTS)) {
    const font = preferences[name as keyof typeof NAMED_FONTS];
    html.style.setProperty(variable, font && `"${font}"`);
  }
}

/** Runs before the first paint, so a page never appears in the wrong colours or fonts, or with the wrong sidebar. */
export const PREFERENCES_SCRIPT = `try{const p=JSON.parse(localStorage.getItem("${KEY}")),h=document.documentElement,f=${JSON.stringify(NAMED_FONTS)};for(const k of ${JSON.stringify(Object.keys(OPTIONS))})if(p[k])h.dataset[k]=p[k];for(const k in f)if(p[k])h.style.setProperty(f[k],'"'+p[k]+'"')}catch{}`;
