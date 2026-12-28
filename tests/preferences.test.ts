import { afterEach, expect, test } from "vitest";
import themes from "../app/themes.css?raw";
import {
  cleanFontName,
  EDITOR_PALETTES,
  holdPreferences,
  KEY,
  MAX_FONT_NAME,
  OWN_PALETTES,
  parsePreferences,
  PREFERENCES_SCRIPT,
  showPreferences,
} from "../app/_lib/preferences.ts";
import { formatTime } from "../app/_lib/time.ts";

afterEach(() => holdPreferences(parsePreferences(null)));

test("the name of a font cannot end its style early", () => {
  expect(cleanFontName('  Fira"; } body { color: red \\ \n')).toBe("Fira; } body { color: red");
  expect(cleanFontName("x".repeat(200))).toHaveLength(MAX_FONT_NAME);
  expect(cleanFontName(7)).toBe("");
});

test("the page shows every choice, and the script before the first paint knows them all", () => {
  const dataset: Record<string, string> = {};
  const style: Record<string, string> = {};
  const html = { dataset, style: { setProperty: (name: string, value: string) => void (style[name] = value) } };
  const chosen = { palette: "nord", textFont: "named", textFontName: "Fira Sans", headingFontName: "Lora", clock: "24" };
  showPreferences(html, parsePreferences(JSON.stringify(chosen)));
  expect(dataset).toMatchObject({ palette: "nord", textFont: "named", codeFont: "commit", clock: "24" });
  expect(style).toEqual({ "--named-text": '"Fira Sans"', "--named-heading": '"Lora"', "--named-code": "" });
  for (const name of [KEY, ...Object.keys(dataset), ...Object.keys(style)]) expect(PREFERENCES_SCRIPT).toContain(`"${name}"`);
});

test("a time follows the chosen clock", () => {
  const afternoon = new Date(2026, 0, 1, 14, 5).toISOString();
  const midnight = new Date(2026, 0, 1, 0, 5).toISOString();
  const choose = (clock: string) => holdPreferences(parsePreferences(JSON.stringify({ clock })));
  expect(formatTime(afternoon, "en-US")).toMatch(/^2:05\sPM$/);
  expect(formatTime(afternoon, "de-DE")).toBe("14:05");
  choose("24");
  expect(formatTime(afternoon, "en-US")).toBe("14:05");
  expect(formatTime(midnight, "en-US")).toBe("00:05");
  choose("12");
  expect(formatTime(afternoon, "de-DE")).toMatch(/2:05\sPM$/);
});

type Colours = Record<string, [light: string, dark: string]>;

const coloursIn = (body: string) =>
  Object.fromEntries(
    [...body.matchAll(/--([\w-]+): light-dark\((#\w{6}), (#\w{6})\)/g)].map(([, colour, light, dark]) => [colour, [light, dark]]),
  ) as Colours;

const blocks = new Map(
  [...themes.matchAll(/\[data-palette="([\w-]+)"\] \{([^}]*)\}/g)].map(([, name, body]) => [name!, coloursIn(body!)]),
);
/** What a theme has when it does not say otherwise. */
const shared = coloursIn(/\[data-palette\] \{([^}]*)\}/.exec(themes)![1]!);

function luminance(hex: string): number {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const value = parseInt(hex.slice(at, at + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(one: string, other: string): number {
  const [light, dark] = [luminance(one), luminance(other)].sort((a, b) => b - a) as [number, number];
  return (light + 0.05) / (dark + 0.05);
}

test("every theme that can be chosen has its colours", () => {
  expect([...blocks.keys(), "turf"].sort()).toEqual([...OWN_PALETTES, ...EDITOR_PALETTES].sort());
});

test.each([...blocks].filter(([, colours]) => colours.page))("text can be read in the theme %s, light and dark", (_, colours) => {
  for (const side of [0, 1] as const) {
    for (const ground of ["page", "side", "sheet", "soft"]) {
      for (const text of ["ink", "quiet", "accent"]) {
        expect(contrast(colours[text]![side], colours[ground]![side]), `${text} on ${ground}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    for (const kind of ["keyword", "string", "number", "type", "function", "added"]) {
      const colour = colours[`code-${kind}`] ?? shared[`code-${kind}`]!;
      for (const ground of ["page", "sheet"]) {
        expect(contrast(colour[side], colours[ground]![side]), `${kind} on ${ground}`).toBeGreaterThanOrEqual(4.5);
      }
    }
    expect(contrast(colours["on-accent"]![side], colours.accent![side])).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#ffffff", colours.panel![side])).toBeGreaterThanOrEqual(4.5);
  }
});
