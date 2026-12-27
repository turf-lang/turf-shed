import { type FormEvent, type ReactNode, type RefObject, useEffect, useId, useState } from "react";
import { ABOUT_LIMIT } from "../../src/person.ts";
import { ApiError, saveAbout } from "../_lib/api.ts";
import { findPerson } from "../_lib/people.ts";
import { APPEARANCES, PALETTES } from "../_lib/preferences.ts";
import { device, useDevice } from "../_lib/use-device.ts";
import { savePreferences, usePreferences } from "../_lib/use-preferences.ts";
import { Icon } from "./icon.tsx";
import { usePeople } from "./people.tsx";
import { SignOut } from "./sign-out.tsx";

export function Settings({ dialog, viewer }: { dialog: RefObject<HTMLDialogElement | null>; viewer: string | null }) {
  const titleId = useId();
  const { palette, appearance, enterSends } = usePreferences();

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
            <Icon name="close" />
          </button>
        </header>
        {viewer !== null && <About viewer={viewer} />}
        <Notifications />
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
        <footer className="settings-footer">
          <p className="quiet">How Shed looks is saved in this browser only.</p>
          <SignOut>Sign out</SignOut>
        </footer>
      </div>
    </dialog>
  );
}

function About({ viewer }: { viewer: string }) {
  const { people, update } = usePeople();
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
      update(viewer, { about: await saveAbout(text) });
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

function Notifications() {
  return (
    <Group title="Notifications on this device">
      <NotificationControls />
    </Group>
  );
}

function NotificationControls() {
  const view = useDevice();
  if (view.status === "not-set-up") {
    return (
      <p className="quiet">
        Notifications aren’t set up on this copy of Shed yet. Whoever runs it can do that; the README says how.
      </p>
    );
  }
  if (view.status === "unsupported") {
    return <p className="quiet">This browser can’t show notifications from Shed. Try another one.</p>;
  }
  if (view.status === "home-screen") return <HomeScreenSteps model={view.model} />;
  if (view.status === "failed") {
    return (
      <div className="device-line">
        <span className="problem">This didn’t load.</span>
        <button className="button small" onClick={() => void device.load()}>
          Try again
        </button>
      </div>
    );
  }

  const { isOn, others, test, problem } = view.status === "ready" ? view : NOTHING_YET;

  function choose(value: "on" | "off") {
    if (view.status !== "ready" || view.isBusy) return;
    // Someone who turned them off has chosen, and "For you" must not ask again.
    savePreferences({ hidesOffer: value === "off" });
    void (value === "on" ? device.turnOn() : device.turnOff());
  }

  return (
    <>
      <Choices
        name="notifications"
        options={[
          { value: "off", label: "Off" },
          { value: "on", label: "On" },
        ]}
        chosen={isOn === null ? null : isOn ? "on" : "off"}
        choose={choose}
      />
      <p className={problem ? "problem" : "quiet"} role="status">
        {problem ?? (
          <>
            When someone mentions you, replies to you, or writes in a thread you wrote in. It shows who and where, never the text.
            {isOn && <span className="desktop-only"> Your browser has to be running, but Shed can be closed.</span>}
          </>
        )}
      </p>
      {isOn && (
        <div className="device-line">
          <span className={test === "sent" ? "told" : test === "failed" ? "problem" : "quiet"} role="status">
            {test === "sent" && <Icon name="check" />}
            {test === "sent" ? "A test is on its way" : test === "failed" ? "The test didn’t go out" : "See if it works"}
          </span>
          <button className="button small" onClick={() => void device.sendTest()}>
            {test === null ? "Send a test" : "Send another"}
          </button>
        </div>
      )}
      {others > 0 && (
        <div className="device-line">
          <span className="quiet">{`${isOn ? "Also on" : "On"} for ${others === 1 ? "1 other device" : `${others} other devices`}`}</span>
          <button className="button small" onClick={() => void device.turnOthersOff()}>
            {others === 1 ? "Turn it off" : "Turn those off"}
          </button>
        </div>
      )}
    </>
  );
}

const NOTHING_YET = { isOn: null, others: 0, test: null, problem: null };

function HomeScreenSteps({ model }: { model: string }) {
  return (
    <>
      <p className="quiet">On an {model}, they work once Shed is on your home screen.</p>
      <ol className="steps">
        <li>
          <p>
            In Safari, tap <strong>Share</strong>. It can be inside the ••• menu.
          </p>
        </li>
        <li>
          <p>
            Choose <strong>Add to Home Screen</strong>.
          </p>
        </li>
        <li>
          <p>Open Shed from there, sign in, and come back to these settings.</p>
        </li>
      </ol>
    </>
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
  /** Null until it is known. */
  chosen: T | null;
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
