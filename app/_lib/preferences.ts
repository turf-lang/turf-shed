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
const PALETTES = [...OWN_PALETTES, ...EDITOR_PALETTES];
const APPEARANCES = ["system", "light", "dark"] as const;
const SIDEBARS = ["shown", "hidden"] as const;

export type Palette = (typeof PALETTES)[number];

export type Preferences = {
  palette: Palette;
  appearance: (typeof APPEARANCES)[number];
  enterSends: boolean;
  /** Whether the member chose, so that "For you" does not offer notifications again. */
  hidesOffer: boolean;
  sidebar: (typeof SIDEBARS)[number];
};

export const KEY = "preferences";
export const DEFAULTS: Preferences = {
  palette: "turf",
  appearance: "system",
  enterSends: true,
  hidesOffer: false,
  sidebar: "shown",
};

/** Anything missing or unknown in what was saved falls back to its default. */
export function parsePreferences(saved: string | null): Preferences {
  let value: Partial<Record<keyof Preferences, unknown>> | null = null;
  try {
    value = JSON.parse(saved ?? "null");
  } catch {}
  return {
    palette: PALETTES.find((name) => name === value?.palette) ?? DEFAULTS.palette,
    appearance: APPEARANCES.find((name) => name === value?.appearance) ?? DEFAULTS.appearance,
    enterSends: typeof value?.enterSends === "boolean" ? value.enterSends : DEFAULTS.enterSends,
    hidesOffer: value?.hidesOffer === true,
    sidebar: SIDEBARS.find((name) => name === value?.sidebar) ?? DEFAULTS.sidebar,
  };
}

/** Runs before the first paint, so a page never appears in the wrong colours or with the wrong sidebar. */
export const PREFERENCES_SCRIPT = `try{const p=JSON.parse(localStorage.getItem("${KEY}"));if(p)Object.assign(document.documentElement.dataset,{palette:p.palette,appearance:p.appearance,sidebar:p.sidebar})}catch{}`;
