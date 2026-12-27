import { type ReactNode, type RefObject, useEffect, useId, useState } from "react";
import { APPEARANCES, PALETTES } from "../_lib/preferences.ts";
import { canNotify } from "../_lib/use-mention-alerts.ts";
import { savePreferences, usePreferences } from "../_lib/use-preferences.ts";

export function Settings({ dialog }: { dialog: RefObject<HTMLDialogElement | null> }) {
  const titleId = useId();
  const { palette, appearance, enterSends, notifies } = usePreferences();
  const [isBlocked, setIsBlocked] = useState(false);

  async function chooseNotifies(wanted: boolean) {
    if (wanted && "Notification" in window) await Notification.requestPermission();
    const isAllowed = wanted && canNotify();
    setIsBlocked(wanted && !isAllowed);
    savePreferences({ notifies: isAllowed });
  }

  // Phone browsers paint their own bars with this colour.
  useEffect(() => {
    const { backgroundColor } = getComputedStyle(document.body);
    for (const meta of document.querySelectorAll<HTMLMetaElement>("meta[name=theme-color]")) {
      if (appearance !== "system" || matchMedia(meta.media).matches) meta.content = backgroundColor;
    }
  }, [palette, appearance]);

  return (
    <dialog
      ref={dialog}
      className="settings"
      aria-labelledby={titleId}
      onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
    >
      <div className="settings-body">
        <header className="pane-header">
          <h2 id={titleId}>Settings</h2>
          <button className="icon-button pane-end" aria-label="Close settings" onClick={() => dialog.current?.close()}>
            <svg viewBox="0 0 20 20" aria-hidden="true">
              <path d="M5 5l10 10M15 5 5 15" />
            </svg>
          </button>
        </header>
        <Group title="Colour">
          <div className="palettes">
            {PALETTES.map((name) => (
              <label key={name} className="palette" data-palette={name}>
                <input
                  type="radio"
                  name="palette"
                  className="visually-hidden"
                  checked={palette === name}
                  onChange={() => savePreferences({ palette: name })}
                />
                <span className="palette-preview" aria-hidden="true" />
                {capitalize(name)}
              </label>
            ))}
          </div>
        </Group>
        <Group title="Appearance">
          <Choices
            name="appearance"
            options={APPEARANCES.map((value) => ({ value, label: capitalize(value) }))}
            chosen={appearance}
            choose={(value) => savePreferences({ appearance: value })}
          />
        </Group>
        <Group title="Enter key" className="desktop-only">
          <Choices
            name="enter"
            options={[
              { value: "send", label: "Sends" },
              { value: "line", label: "Starts a new line" },
            ]}
            chosen={enterSends ? "send" : "line"}
            choose={(value) => savePreferences({ enterSends: value === "send" })}
          />
          <p className="quiet">
            {enterSends ? "Shift+Enter starts a new line." : "Ctrl+Enter sends, or ⌘+Enter on a Mac."}
          </p>
        </Group>
        <Group title="When someone mentions you" className="desktop-only">
          <Choices
            name="notifies"
            options={[
              { value: "off", label: "Only mark the channel" },
              { value: "on", label: "Also notify me" },
            ]}
            chosen={notifies && canNotify() ? "on" : "off"}
            choose={(value) => void chooseNotifies(value === "on")}
          />
          <p className="quiet" role="status">
            {isBlocked
              ? "Your browser blocks notifications from Shed. Allow them in its settings for this site, then try again."
              : "Notifications need Shed open in a tab, and can take a minute."}
          </p>
        </Group>
        <footer className="settings-footer">
          <p className="quiet">Saved in this browser only.</p>
          <a className="button" href="/cdn-cgi/access/logout">
            Sign out
          </a>
        </footer>
      </div>
    </dialog>
  );
}

function Group({ title, className = "", children }: { title: string; className?: string; children: ReactNode }) {
  return (
    <fieldset className={`settings-group ${className}`}>
      <legend>{title}</legend>
      {children}
    </fieldset>
  );
}

type ChoicesProps<T extends string> = {
  name: string;
  options: { value: T; label: string }[];
  chosen: T;
  choose: (value: T) => void;
};

function Choices<T extends string>({ name, options, chosen, choose }: ChoicesProps<T>) {
  return (
    <div className="choices">
      {options.map(({ value, label }) => (
        <label key={value} className="choice">
          <input
            type="radio"
            name={name}
            className="visually-hidden"
            checked={value === chosen}
            onChange={() => choose(value)}
          />
          {label}
        </label>
      ))}
    </div>
  );
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}
