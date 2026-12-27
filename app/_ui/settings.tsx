import { type FormEvent, type ReactNode, type RefObject, useEffect, useId, useState } from "react";
import { ABOUT_LIMIT } from "../../src/person.ts";
import { ApiError, saveAbout } from "../_lib/api.ts";
import { findPerson } from "../_lib/people.ts";
import { APPEARANCES, PALETTES } from "../_lib/preferences.ts";
import { canNotify } from "../_lib/use-mention-alerts.ts";
import { savePreferences, usePreferences } from "../_lib/use-preferences.ts";
import { usePeople } from "./people.tsx";

export function Settings({ dialog, viewer }: { dialog: RefObject<HTMLDialogElement | null>; viewer: string | null }) {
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
        {viewer !== null && <About viewer={viewer} />}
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
          <p className="quiet">The rest is saved in this browser only.</p>
          <a className="button" href="/cdn-cgi/access/logout">
            Sign out
          </a>
        </footer>
      </div>
    </dialog>
  );
}

function About({ viewer }: { viewer: string }) {
  const { people, setAbout } = usePeople();
  const saved = findPerson(people, viewer)?.about ?? "";
  const [typed, setTyped] = useState<string | null>(null);
  const [phase, setPhase] = useState<"idle" | "saving" | "saved">("idle");
  const [problem, setProblem] = useState<string | null>(null);
  const text = typed ?? saved;

  async function save(event: FormEvent) {
    event.preventDefault();
    setPhase("saving");
    setProblem(null);
    try {
      setAbout(viewer, await saveAbout(text));
      setTyped(null);
      setPhase("saved");
    } catch (error) {
      const reasons = error instanceof ApiError ? error.problems.join("; ").replace(/^about/, "it") : "";
      setProblem(reasons ? `Not saved: ${reasons}.` : "That didn’t save. Try again.");
      setPhase("idle");
    }
  }

  return (
    <Group title="About you">
      <form className="about" onSubmit={save}>
        <input
          aria-label="About you"
          placeholder="What you work on, for example"
          maxLength={ABOUT_LIMIT}
          value={text}
          readOnly={phase === "saving"}
          onChange={(event) => {
            setTyped(event.target.value);
            setPhase("idle");
          }}
        />
        <button className="button" disabled={phase === "saving" || text === saved}>
          {phase === "saved" ? "Saved" : "Save"}
        </button>
      </form>
      <p className={problem ? "problem" : "quiet"} role="status">
        {problem ?? "One line that everyone sees on your profile."}
      </p>
    </Group>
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
