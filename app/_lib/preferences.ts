export const PALETTES = ["turf", "lagoon", "dusk", "plum", "slate"] as const;
export const APPEARANCES = ["system", "light", "dark"] as const;

export type Preferences = {
  palette: (typeof PALETTES)[number];
  appearance: (typeof APPEARANCES)[number];
  enterSends: boolean;
};

export const KEY = "preferences";
export const DEFAULTS: Preferences = { palette: "turf", appearance: "system", enterSends: true };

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
  };
}

/** Runs before the first paint, so a page never appears in the wrong colours. */
export const PREFERENCES_SCRIPT = `try{const p=JSON.parse(localStorage.getItem("${KEY}"));if(p)Object.assign(document.documentElement.dataset,{palette:p.palette,appearance:p.appearance})}catch{}`;
