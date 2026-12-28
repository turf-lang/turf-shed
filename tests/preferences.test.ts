import { expect, test } from "vitest";
import themes from "../app/themes.css?raw";
import { EDITOR_PALETTES, OWN_PALETTES } from "../app/_lib/preferences.ts";

type Colours = Record<string, [light: string, dark: string]>;

const blocks = new Map(
  [...themes.matchAll(/\[data-palette="([\w-]+)"\] \{([^}]*)\}/g)].map(([, name, body]) => [
    name!,
    Object.fromEntries(
      [...body!.matchAll(/--([\w-]+): light-dark\((#\w{6}), (#\w{6})\)/g)].map(([, colour, light, dark]) => [colour, [light, dark]]),
    ) as Colours,
  ]),
);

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
    expect(contrast(colours["on-accent"]![side], colours.accent![side])).toBeGreaterThanOrEqual(4.5);
    expect(contrast("#ffffff", colours.panel![side])).toBeGreaterThanOrEqual(4.5);
  }
});
