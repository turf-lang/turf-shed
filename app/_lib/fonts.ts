/** Has letters whose widths differ a lot between fonts. */
const SAMPLE = "mmmmWWiillI10 @%";
const GENERIC = ["serif", "sans-serif", "monospace"];

/** Whether this device can show the font, whose name must be clean. A browser has no list to look in, but text gets another width in a font that exists. */
export async function hasFont(name: string): Promise<boolean> {
  const font = `"${name}"`;
  // One that Shed brings has to load before it can be measured.
  await document.fonts.load(`72px ${font}`).catch(() => {});
  const context = document.createElement("canvas").getContext("2d")!;
  const widthIn = (family: string) => {
    context.font = `72px ${family}`;
    return context.measureText(SAMPLE).width;
  };
  return GENERIC.some((generic) => widthIn(`${font}, ${generic}`) !== widthIn(generic));
}
