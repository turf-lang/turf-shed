import { afterEach, describe, expect, it, vi } from "vitest";

function tabStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

/** Loading the module again forgets what it held in memory, as reloading the page does. */
async function loadPage() {
  vi.resetModules();
  return import("../app/_lib/unsent.ts");
}

afterEach(() => vi.unstubAllGlobals());

describe("text that was not sent", () => {
  it("is still there after a reload, for its own channel only", async () => {
    vi.stubGlobal("sessionStorage", tabStorage());
    (await loadPage()).keepUnsent("general", "half a thought");

    const { readUnsent } = await loadPage();

    expect(readUnsent("general")).toBe("half a thought");
    expect(readUnsent("general/12")).toBe("");
  });

  it("does not come back once it was sent or cleared", async () => {
    vi.stubGlobal("sessionStorage", tabStorage());
    const page = await loadPage();
    page.keepUnsent("general", "half a thought");
    page.keepUnsent("general", "");

    expect(page.readUnsent("general")).toBe("");
    expect((await loadPage()).readUnsent("general")).toBe("");
  });

  it("survives a visit to another channel when the browser refuses storage", async () => {
    const refuse = () => {
      throw new Error("refused");
    };
    vi.stubGlobal("sessionStorage", { getItem: refuse, setItem: refuse, removeItem: refuse });
    const page = await loadPage();
    page.keepUnsent("general", "half a thought");

    expect(page.readUnsent("general")).toBe("half a thought");
    expect(page.readUnsent("other")).toBe("");
  });
});
