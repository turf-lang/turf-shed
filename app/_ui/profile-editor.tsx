import { type ChangeEvent, type CSSProperties, type FormEvent, useId, useRef, useState } from "react";
import { ABOUT_LIMIT, HUES, type Profile, REAL_NAME_LIMIT, tidyGithub } from "../../src/person.ts";
import { ApiError, picturePath, removePicture, savePicture, saveProfile } from "../_lib/api.ts";
import { findPerson, placeHueOf } from "../_lib/people.ts";
import { openPicture, PICTURE_TYPES, toJpeg } from "../_lib/picture.ts";
import { Icon } from "./icon.tsx";
import { usePeople } from "./people.tsx";
import { PictureBox } from "./picture-box.tsx";

const HUE_NAMES: Record<(typeof HUES)[number], string> = {
  22: "Red",
  48: "Orange",
  125: "Olive",
  150: "Green",
  175: "Mint",
  200: "Teal",
  230: "Sky",
  255: "Blue",
  280: "Indigo",
  305: "Violet",
  330: "Magenta",
  355: "Pink",
};

const NO_PROFILE = { realName: null, about: "", hue: null, github: null, picture: null };

/** What was changed and not saved yet. A new picture is not a file until then, and null takes the old one away. */
type Draft = Partial<Pick<Profile, "about" | "hue">> & { realName?: string; github?: string; picture?: HTMLCanvasElement | null };

export function ProfileEditor({ viewer }: { viewer: string }) {
  const { people, update } = usePeople();
  const saved = findPerson(people, viewer) ?? NO_PROFILE;
  const [draft, setDraft] = useState<Draft>({});
  const [phase, setPhase] = useState<"idle" | "saving" | "saved">("idle");
  const [problem, setProblem] = useState<string | null>(null);
  const [opened, setOpened] = useState<HTMLCanvasElement | null>(null);
  const [isOpening, setIsOpening] = useState(false);
  const hueId = useId();
  const files = useRef<HTMLInputElement>(null);

  const { about = saved.about, hue = saved.hue, github = saved.github ?? "", picture = saved.picture } = draft;
  const realName = draft.realName ?? saved.realName ?? "";
  const shown = realName.trim() || viewer;
  const changes: Partial<Profile> = {
    ...(realName !== (saved.realName ?? "") && { realName }),
    ...(about !== saved.about && { about }),
    ...(hue !== saved.hue && { hue }),
    ...(github !== (saved.github ?? "") && { github }),
  };
  const hasFields = Object.keys(changes).length > 0;
  const hasPicture = picture !== saved.picture;
  const canSave = (hasFields || hasPicture) && phase !== "saving";

  function change(part: Draft) {
    if (phase === "saving") return;
    setDraft((known) => ({ ...known, ...part }));
    setPhase("idle");
    setProblem(null);
  }

  async function choose(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    // Without this, choosing the same file again would do nothing.
    event.target.value = "";
    if (!file) return;
    setIsOpening(true);
    setProblem(null);
    try {
      setOpened(await openPicture(file));
    } catch {
      setProblem("This file didn’t open as a picture. Try a JPEG or a PNG.");
    }
    setIsOpening(false);
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!canSave) return;
    setPhase("saving");
    setProblem(null);
    try {
      if (hasFields) {
        update(viewer, await saveProfile(changes));
        setDraft(({ picture }) => ({ picture }));
      }
      if (hasPicture) {
        const isNew = typeof picture === "object" && picture !== null;
        const id = isNew ? await savePicture(await toJpeg(picture)) : await removePicture();
        update(viewer, { picture: id });
      }
      setDraft({});
      setPhase("saved");
    } catch (error) {
      setProblem(describe(error));
      setPhase("idle");
    }
  }

  return (
    <>
      <form className="profile-editor" onSubmit={save}>
        <div
          className="profile-preview"
          style={{ "--person-hue": hue ?? placeHueOf(people, viewer) } as CSSProperties}
        >
          <div className="profile-banner" />
          <span className="avatar" data-kind="person" aria-hidden="true">
            {Array.from(shown)[0]?.toUpperCase()}
            {typeof picture === "string" && <img src={picturePath(picture)} alt="" />}
            {typeof picture === "object" && picture !== null && <Drawn picture={picture} />}
          </span>
          <div className="profile-preview-row">
            <div className="profile-names">
              <strong className="clipped">{shown}</strong>
              {shown !== viewer && <span className="quiet clipped">@{viewer}</span>}
            </div>
            <div className="profile-picture-buttons">
              <input ref={files} type="file" accept={PICTURE_TYPES} hidden onChange={(event) => void choose(event)} />
              <button type="button" className="button small" disabled={isOpening} onClick={() => files.current!.click()}>
                {isOpening ? "Opening…" : picture === null ? "Add a picture" : "Change picture"}
              </button>
              {picture !== null && (
                <button type="button" className="button small" onClick={() => change({ picture: null })}>
                  Remove
                </button>
              )}
            </div>
          </div>
        </div>

        <div className="field" role="radiogroup" aria-labelledby={hueId}>
          <div className="hue-title">
            <span id={hueId}>Your colour</span>
            {hue !== null && (
              <button type="button" className="link-button" onClick={() => change({ hue: null })}>
                Use my first one
              </button>
            )}
          </div>
          <div className="hues">
            {HUES.map((one) => (
              <label key={one} className="hue" title={HUE_NAMES[one]} style={{ "--person-hue": one } as CSSProperties}>
                <input
                  type="radio"
                  name="hue"
                  className="visually-hidden"
                  aria-label={HUE_NAMES[one]}
                  checked={hue === one}
                  onChange={() => change({ hue: one })}
                />
                {hue === one && <Icon name="check" />}
              </label>
            ))}
          </div>
        </div>

        <div className="profile-pair">
          <label className="field">
            Real name
            <input
              className="text-field"
              placeholder={`Shown instead of “${viewer}”`}
              autoComplete="name"
              maxLength={REAL_NAME_LIMIT}
              value={realName}
              onChange={(event) => change({ realName: event.target.value })}
            />
          </label>
          <label className="field">
            GitHub
            <span className="github-field">
              <span className="quiet">github.com/</span>
              <input
                value={github}
                autoCapitalize="none"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                onChange={(event) => change({ github: tidyGithub(event.target.value) })}
              />
            </span>
          </label>
        </div>

        <label className="field">
          About you
          <input
            className="text-field"
            placeholder="What you work on, for example"
            maxLength={ABOUT_LIMIT}
            value={about}
            onChange={(event) => change({ about: event.target.value })}
          />
        </label>

        <div className="profile-save">
          <p className={problem ? "problem" : "quiet"} role="status">
            {problem ?? "Everyone on your team sees this."}
          </p>
          <button className={`button ${canSave ? "primary" : ""}`} disabled={!canSave}>
            {phase === "saved" ? "Saved" : "Save"}
          </button>
        </div>
      </form>
      {opened && <PictureBox picture={opened} use={(part) => change({ picture: part })} close={() => setOpened(null)} />}
    </>
  );
}

/** A picture that is not saved has no address yet, and the page may not load one that the browser makes up. */
function Drawn({ picture }: { picture: HTMLCanvasElement }) {
  return (
    <canvas
      ref={(canvas) => canvas?.getContext("2d")!.drawImage(picture, 0, 0)}
      width={picture.width}
      height={picture.height}
    />
  );
}

function describe(error: unknown): string {
  const [reason] = error instanceof ApiError ? error.problems : [];
  if (reason?.startsWith("github")) return "That isn’t the name of a GitHub account.";
  return reason ? `Not saved: ${reason.replace(/^about/, "“About you”").replace(/^realName/, "your real name")}.` : "That didn’t save. Try again.";
}
