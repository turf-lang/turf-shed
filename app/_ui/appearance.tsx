import { useEffect, useRef, useState } from "react";
import { EDITOR_PALETTES, OWN_PALETTES, type Palette } from "../_lib/preferences.ts";
import { savePreferences, usePreferences } from "../_lib/use-preferences.ts";
import { Choices } from "./choices.tsx";
import { Icon } from "./icon.tsx";
import { SettingsGroup } from "./settings-group.tsx";

const NAMES: Record<Palette, string> = {
  turf: "Turf",
  black: "Black",
  slate: "Slate",
  lagoon: "Lagoon",
  dusk: "Dusk",
  plum: "Plum",
  midnight: "Midnight",
  moss: "Moss",
  orchid: "Orchid",
  paper: "Paper",
  "tokyo-night": "Tokyo Night",
  github: "GitHub",
  gruvbox: "Gruvbox",
  catppuccin: "Catppuccin",
  one: "One",
  nord: "Nord",
  "rose-pine": "Rosé Pine",
  solarized: "Solarized",
};

/** The settings for colours. */
export function Appearance() {
  const { appearance } = usePreferences();
  return (
    <>
      <SettingsGroup title="Theme">
        <ThemeRow title="Shed’s own" palettes={OWN_PALETTES} />
        <ThemeRow title="From code editors" palettes={EDITOR_PALETTES} />
      </SettingsGroup>
      <SettingsGroup title="Light or dark">
        <Choices
          name="appearance"
          options={[
            { value: "system", label: "System" },
            { value: "light", label: "Light" },
            { value: "dark", label: "Dark" },
          ]}
          chosen={appearance}
          choose={(value) => savePreferences({ appearance: value })}
        />
        <p className="quiet">Every theme has both. Saved in this browser only.</p>
      </SettingsGroup>
    </>
  );
}

function ThemeRow({ title, palettes }: { title: string; palettes: readonly Palette[] }) {
  const { palette } = usePreferences();
  const row = useRef<HTMLDivElement>(null);
  const [ends, setEnds] = useState({ isAtStart: true, isAtEnd: false });

  function findEnds() {
    const { scrollLeft, clientWidth, scrollWidth } = row.current!;
    const next = { isAtStart: scrollLeft < 8, isAtEnd: scrollLeft + clientWidth > scrollWidth - 8 };
    setEnds((old) => (old.isAtStart === next.isAtStart && old.isAtEnd === next.isAtEnd ? old : next));
  }

  // The row has no width while the settings are closed, so it finds the chosen theme each time they open.
  useEffect(() => {
    const element = row.current!;
    let wasShown = false;
    const observer = new ResizeObserver(() => {
      const isShown = element.clientWidth > 0;
      const chosen = element.querySelector<HTMLElement>(".theme:has(:checked)");
      if (isShown && !wasShown && chosen) element.scrollLeft = chosen.offsetLeft - element.offsetLeft - 4;
      wasShown = isShown;
      if (isShown) findEnds();
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  function slide(direction: -1 | 1) {
    const isCalm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const card = row.current!.firstElementChild as HTMLElement;
    row.current!.scrollBy({ left: direction * (row.current!.clientWidth - card.offsetWidth), behavior: isCalm ? "instant" : "smooth" });
  }

  return (
    <div className="theme-row">
      <header>
        <h3>{title}</h3>
        <button type="button" className="icon-button" aria-label={`Earlier themes, ${title}`} disabled={ends.isAtStart} onClick={() => slide(-1)}>
          <Icon name="left" />
        </button>
        <button type="button" className="icon-button" aria-label={`More themes, ${title}`} disabled={ends.isAtEnd} onClick={() => slide(1)}>
          <Icon name="right" />
        </button>
      </header>
      <div ref={row} className="themes" onScroll={findEnds}>
        {palettes.map((name) => (
          <label key={name} className="theme">
            <input
              type="radio"
              name="palette"
              className="visually-hidden"
              checked={palette === name}
              onChange={() => savePreferences({ palette: name })}
            />
            <ThemePicture palette={name} />
            {NAMES[name]}
          </label>
        ))}
      </div>
    </div>
  );
}

function ThemePicture({ palette }: { palette: Palette }) {
  const message = (
    <span className="theme-message">
      <b />
      <i />
      <i />
    </span>
  );
  return (
    <span className="theme-picture" data-palette={palette} aria-hidden="true">
      <span className="theme-sidebar">
        <i />
        <i />
        <i />
        <i />
      </span>
      <span className="theme-chat">
        {message}
        {message}
        <span className="theme-box">
          <i />
        </span>
      </span>
    </span>
  );
}
