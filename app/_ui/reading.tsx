import { type CSSProperties, useEffect, useId, useState, useSyncExternalStore } from "react";
import { hasFont } from "../_lib/fonts.ts";
import { cleanFontName, type CodeFont, type HeadingFont, MAX_FONT_NAME, type TextFont } from "../_lib/preferences.ts";
import { formatTime } from "../_lib/time.ts";
import { savePreferences, usePreferences } from "../_lib/use-preferences.ts";
import { Choices } from "./choices.tsx";
import { SettingsGroup } from "./settings-group.tsx";

type Font<T> = { value: T; name: string; note: string; family: string };

const NAMED = { value: "named", name: "Another…", note: "Installed on this device", family: "inherit" } as const;

const TEXT_FONTS: Font<TextFont>[] = [
  { value: "albert", name: "Albert Sans", note: "Shed’s own", family: "var(--font-text)" },
  { value: "inter", name: "Inter", note: "Plain and even", family: "var(--font-inter)" },
  { value: "atkinson", name: "Atkinson", note: "Letters hard to mix up", family: "var(--font-atkinson)" },
  { value: "device", name: "Your device’s", note: "What other apps use", family: "system-ui" },
  NAMED,
];

const HEADING_FONTS: Font<HeadingFont>[] = [
  { value: "gabarito", name: "Gabarito", note: "Shed’s own", family: "var(--font-heading)" },
  { value: "text", name: "Same as text", note: "One font for both", family: "var(--text)" },
  { value: "inter", name: "Inter", note: "Plain and even", family: "var(--font-inter)" },
  { value: "atkinson", name: "Atkinson", note: "Letters hard to mix up", family: "var(--font-atkinson)" },
  { value: "device", name: "Your device’s", note: "What other apps use", family: "system-ui" },
  NAMED,
];

const CODE_FONTS: Font<CodeFont>[] = [
  { value: "commit", name: "Commit Mono", note: "Shed’s own", family: '"Commit Mono"' },
  { value: "jetbrains", name: "JetBrains Mono", note: "Tall letters", family: "var(--font-jetbrains)" },
  { value: "geist", name: "Geist Mono", note: "Round and light", family: "var(--font-geist)" },
  NAMED,
];

/** The settings for how messages read. */
export function Reading() {
  const preferences = usePreferences();
  const { textFont, textFontName, headingFont, headingFontName, codeFont, codeFontName, textSize, spacing, clock } = preferences;
  return (
    <>
      <Sample />
      <SettingsGroup title="Text font">
        <Fonts name="text-font" fonts={TEXT_FONTS} chosen={textFont} choose={(value) => savePreferences({ textFont: value })} />
        {textFont === "named" && (
          <FontName name={textFontName} fallback="Albert Sans" change={(name) => savePreferences({ textFontName: name })} />
        )}
      </SettingsGroup>
      <SettingsGroup title="Heading font">
        <Fonts
          name="heading-font"
          fonts={HEADING_FONTS}
          chosen={headingFont}
          choose={(value) => savePreferences({ headingFont: value })}
        />
        {headingFont === "named" && (
          <FontName name={headingFontName} fallback="Gabarito" change={(name) => savePreferences({ headingFontName: name })} />
        )}
      </SettingsGroup>
      <SettingsGroup title="Code font">
        <Fonts name="code-font" fonts={CODE_FONTS} chosen={codeFont} choose={(value) => savePreferences({ codeFont: value })} />
        {codeFont === "named" && (
          <FontName name={codeFontName} fallback="Commit Mono" change={(name) => savePreferences({ codeFontName: name })} />
        )}
      </SettingsGroup>
      <SettingsGroup title="Text size">
        <Choices
          name="text-size"
          options={[
            { value: "small", label: "Small" },
            { value: "normal", label: "Normal" },
            { value: "large", label: "Large" },
          ]}
          chosen={textSize}
          choose={(value) => savePreferences({ textSize: value })}
        />
      </SettingsGroup>
      <SettingsGroup title="Space between messages">
        <Choices
          name="spacing"
          options={[
            { value: "roomy", label: "Roomy" },
            { value: "compact", label: "Compact" },
          ]}
          chosen={spacing}
          choose={(value) => savePreferences({ spacing: value })}
        />
      </SettingsGroup>
      <SettingsGroup title="Clock">
        <Choices
          name="clock"
          options={[
            { value: "device", label: "As this device" },
            { value: "12", label: "12 hours" },
            { value: "24", label: "24 hours" },
          ]}
          chosen={clock}
          choose={(value) => savePreferences({ clock: value })}
        />
        <p className="quiet">Saved in this browser only.</p>
      </SettingsGroup>
    </>
  );
}

const SAMPLE_TIME = new Date(2026, 0, 1, 14, 5).toISOString();

/** The server does not know which clock the browser uses. If they wrote different times, React would build the whole page
 * again, without the theme. */
const useSampleTime = () => useSyncExternalStore(() => () => {}, () => formatTime(SAMPLE_TIME), () => "");

/** A heading, and a message with the letters and digits that some fonts draw alike. */
function Sample() {
  const time = useSampleTime();
  return (
    <div className="sample" role="img" aria-label="A heading and a message as they look with these settings">
      <span className="sample-heading">Parser: ready for review</span>
      <span className="avatar" data-kind="person" style={{ "--person-hue": 255 } as CSSProperties}>
        B
      </span>
      <div>
        <p className="post-by">
          <strong>bob</strong> <time className="quiet">{time}</time>
        </p>
        <div className="notes post-body">
          <p>The parser reads 0–9 and Il1 without a mistake now.</p>
          <pre className="post-code">
            <code>let ok = 0O1l != 10;</code>
          </pre>
        </div>
      </div>
    </div>
  );
}

type FontsProps<T> = { name: string; fonts: Font<T>[]; chosen: T; choose: (value: T) => void };

function Fonts<T extends string>({ name, fonts, chosen, choose }: FontsProps<T>) {
  return (
    <div className="fonts">
      {fonts.map(({ value, name: title, note, family }) => (
        <label key={value} className="font">
          <input type="radio" name={name} className="visually-hidden" checked={value === chosen} onChange={() => choose(value)} />
          <strong style={{ fontFamily: family }}>{title}</strong>
          <span className="quiet">{note}</span>
        </label>
      ))}
    </div>
  );
}

function FontName({ name, fallback, change }: { name: string; fallback: string; change: (name: string) => void }) {
  const id = useId();
  const [typed, setTyped] = useState(name);
  const wanted = cleanFontName(typed);
  const isFound = useHasFont(wanted);

  return (
    <div className="font-name">
      <label htmlFor={id}>Name of the font</label>
      <input
        id={id}
        className="text-field"
        value={typed}
        maxLength={MAX_FONT_NAME}
        autoComplete="off"
        spellCheck={false}
        aria-describedby={`${id}-note`}
        onChange={(event) => {
          setTyped(event.target.value);
          change(cleanFontName(event.target.value));
        }}
      />
      <p id={`${id}-note`} className="quiet" role="status" data-missing={isFound === false || undefined}>
        {wanted === "" && "As other apps on this device write it."}
        {isFound === true && "Found on this device."}
        {isFound === false && `This device has no font called “${wanted}”, so Shed shows ${fallback}.`}
      </p>
    </div>
  );
}

/** Null while it is not known, such as during typing, when every unfinished name would be missing. */
function useHasFont(name: string): boolean | null {
  const [found, setFound] = useState<{ name: string; isFound: boolean } | null>(null);
  useEffect(() => {
    if (!name) return;
    let isCurrent = true;
    const timer = setTimeout(() => void hasFont(name).then((isFound) => isCurrent && setFound({ name, isFound })), 400);
    return () => {
      isCurrent = false;
      clearTimeout(timer);
    };
  }, [name]);
  return found?.name === name ? found.isFound : null;
}
