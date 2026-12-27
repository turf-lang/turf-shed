import { type ReactNode, type RefObject, useEffect, useId, useRef } from "react";
import { flushSync } from "react-dom";
import { APPEARANCES, PALETTES } from "../_lib/preferences.ts";
import { device, useDevice } from "../_lib/use-device.ts";
import { savePreferences, usePreferences } from "../_lib/use-preferences.ts";
import { Icon } from "./icon.tsx";
import { ProfileEditor } from "./profile-editor.tsx";
import { SignOut } from "./sign-out.tsx";

const TITLES = {
  profile: "Your profile",
  appearance: "Appearance",
  notifications: "Notifications",
  keyboard: "Keyboard",
};
const ICONS = { profile: "person", appearance: "appearance", notifications: "bell", keyboard: "keyboard" } as const;

export type SettingsSection = keyof typeof TITLES;

type Props = {
  dialog: RefObject<HTMLDialogElement | null>;
  viewer: string | null;
  /** Null for the list of sections on a phone, and for the first one on a wider screen, which shows both. */
  section: SettingsSection | null;
  open: (section: SettingsSection | null) => void;
};

export function Settings({ dialog, viewer, section, open }: Props) {
  const titleId = useId();
  const back = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLElement>(null);
  const { palette, appearance } = usePreferences();
  const sections = (Object.keys(TITLES) as SettingsSection[]).filter((name) => name !== "profile" || viewer !== null);
  const current = section ?? sections[0]!;

  // Phone browsers paint their own bars with this colour.
  useEffect(() => {
    const { backgroundColor } = getComputedStyle(document.body);
    for (const meta of document.querySelectorAll<HTMLMetaElement>("meta[name=theme-color]")) {
      if (appearance !== "system" || matchMedia(meta.media).matches) meta.content = backgroundColor;
    }
  }, [palette, appearance]);

  function choose(name: SettingsSection) {
    flushSync(() => open(name));
    // Shown only on a phone, where the button that had the focus is gone now.
    back.current!.focus();
  }

  function goBack() {
    flushSync(() => open(null));
    list.current!.querySelector<HTMLElement>(`[data-section="${current}"]`)?.focus();
  }

  const close = (
    <button className="icon-button pane-end" aria-label="Close settings" onClick={() => dialog.current?.close()}>
      <Icon name="close" />
    </button>
  );

  return (
    <dialog
      ref={dialog}
      className="settings settings-wide"
      aria-labelledby={titleId}
      onClick={(event) => event.target === event.currentTarget && event.currentTarget.close()}
    >
      <div className="settings-body" data-open={section !== null || undefined}>
        <nav ref={list} className="settings-list" aria-labelledby={titleId}>
          <header className="pane-header">
            <h2 id={titleId}>Settings</h2>
            {close}
          </header>
          {sections.map((name) => (
            <button
              key={name}
              className={`settings-link ${name === "keyboard" ? "desktop-only" : ""}`}
              data-section={name}
              aria-current={name === current || undefined}
              onClick={() => choose(name)}
            >
              <Icon name={ICONS[name]} />
              {TITLES[name]}
              <Icon name="right" className="settings-go" />
            </button>
          ))}
          <SignOut className="settings-link">
            <Icon name="sign-out" />
            Sign out
          </SignOut>
        </nav>
        <div className="settings-pane">
          <header className="pane-header">
            <button ref={back} className="icon-button pane-back" aria-label="Back to all settings" onClick={goBack}>
              <Icon name="left" />
            </button>
            <h2>{TITLES[current]}</h2>
            {close}
          </header>
          {/* All of them stay, so that a profile that is not saved yet survives a look at another section. */}
          {viewer !== null && (
            <div className="settings-content" hidden={current !== "profile"}>
              <ProfileEditor viewer={viewer} />
            </div>
          )}
          <div className="settings-content" hidden={current !== "appearance"}>
            <Appearance />
          </div>
          <div className="settings-content" hidden={current !== "notifications"}>
            <Group title="On this device">
              <NotificationControls />
            </Group>
          </div>
          <div className="settings-content" hidden={current !== "keyboard"}>
            <EnterKey />
          </div>
        </div>
      </div>
    </dialog>
  );
}

function Appearance() {
  const { palette, appearance } = usePreferences();
  return (
    <>
      <Group title="Theme">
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
      <Group title="Light or dark">
        <Choices
          name="appearance"
          options={APPEARANCES.map((value) => ({ value, label: capitalize(value) }))}
          chosen={appearance}
          choose={(value) => savePreferences({ appearance: value })}
        />
        <p className="quiet">Saved in this browser only.</p>
      </Group>
    </>
  );
}

function EnterKey() {
  const { enterSends } = usePreferences();
  return (
    <Group title="Enter key">
      <Choices
        name="enter"
        options={[
          { value: "send", label: "Sends" },
          { value: "line", label: "Starts a new line" },
        ]}
        chosen={enterSends ? "send" : "line"}
        choose={(value) => savePreferences({ enterSends: value === "send" })}
      />
      <p className="quiet">{enterSends ? "Shift+Enter starts a new line." : "Ctrl+Enter sends, or ⌘+Enter on a Mac."}</p>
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

  const { isOn, others, problem } = view.status === "ready" ? view : NOTHING_YET;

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

const NOTHING_YET = { isOn: null, others: 0, problem: null };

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

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <fieldset className="settings-group">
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
