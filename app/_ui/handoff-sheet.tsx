import type { ReactNode } from "react";
import type { Handoff } from "../../src/handoff.ts";
import { changedFields } from "../_lib/history.ts";
import { parseNotes } from "../_lib/notes.ts";
import { formatAge, formatMoment } from "../_lib/time.ts";
import { useClock } from "../_lib/use-preferences.ts";
import { Avatar } from "./avatar.tsx";
import { KeyRemoved } from "./leak-box.tsx";
import { Notes } from "./notes.tsx";
import { Name, Profile } from "./people.tsx";
import { PageTitle } from "./page-title.tsx";
import { Parts } from "./parts.tsx";

const HEADLINE_LENGTH = 180;

type Props = {
  handoff: Handoff;
  /** An earlier version of the same draft. Fields that differ from it are marked. */
  before?: Handoff;
  headingLevel?: "h1" | "h2";
};

export function HandoffSheet({ handoff, before = handoff, headingLevel: Heading = "h1" }: Props) {
  useClock();
  const { number, author, agent, repo, branch, next, publishedAt, updatedAt } = handoff;
  const changed = new Set(changedFields(before, handoff));
  const [first, ...others] = parseNotes(next);
  const isHeadline =
    first?.kind === "text" && others.length === 0 && next.length <= HEADLINE_LENGTH && !next.trim().includes("\n");
  const previous = (field: "blockers" | "inProgress" | "gotchas" | "done") =>
    changed.has(field) ? before[field] : undefined;

  return (
    <article className="sheet">
      <PageTitle>{`${repo} on ${branch}`}</PageTitle>
      <div className="sheet-top">
        <div className="byline">
          <Profile who={{ name: author, agent: null }}>
            <Avatar name={author} />
            <span className="visually-hidden">Profile of <Name of={author} /></span>
          </Profile>
          <p>
            {handoff.state === "draft" ? "You" : <Name of={author} />}
            {agent && `, with ${agent}`}
            <br />
            <span className="quiet">
              {repo} on {branch}, {publishedAt ? formatMoment(publishedAt) : formatAge(updatedAt)}
            </span>
          </p>
        </div>
        {(changed.has("repo") || changed.has("branch")) && (
          <Change before={`${before.repo} on ${before.branch}`}>This draft moved to another branch.</Change>
        )}
        <div className="decision-headline">
          {number !== null && (
            <p>
              <span className="quiet">Handoff {number}</span>
            </p>
          )}
          <div>
            {isHeadline ? (
              <Heading className="next">
                Next: <Parts parts={first.parts} />
              </Heading>
            ) : (
              <>
                <Heading className="next">Next</Heading>
                <Notes text={next} />
              </>
            )}
            {changed.has("next") && <Change before={before.next} />}
          </div>
        </div>
        <KeyRemoved from={handoff} />
      </div>
      <Part title="Blocked" text={handoff.blockers} before={previous("blockers")} isWarning />
      <Part title="In progress" text={handoff.inProgress} before={previous("inProgress")} />
      <Part title="Gotchas" text={handoff.gotchas} before={previous("gotchas")} />
      <Part title="Done" text={handoff.done} before={previous("done")} />
      <section className="part">
        <h2>Commit</h2>
        <div className="commit">
          <code>{handoff.commit}</code>
          {handoff.pushed ? (
            <span className="quiet">Pushed</span>
          ) : (
            <span>
              <strong>Not pushed.</strong> It may only exist on <Name of={author} />’s computer.
            </span>
          )}
          {(changed.has("commit") || changed.has("pushed")) && (
            <Change before={`${before.commit}, ${before.pushed ? "pushed" : "not pushed"}`} />
          )}
        </div>
      </section>
    </article>
  );
}

type PartProps = { title: string; text: string; before: string | undefined; isWarning?: boolean };

function Part({ title, text, before, isWarning = false }: PartProps) {
  const isEmpty = text.trim() === "";
  return (
    <section className={isWarning && !isEmpty ? "part warning" : "part"}>
      <h2>{title}</h2>
      <div>
        {isEmpty ? <p className="quiet">Nothing noted</p> : <Notes text={text} />}
        {before !== undefined && <Change before={before} />}
      </div>
    </section>
  );
}

function Change({ before, children }: { before: string; children?: ReactNode }) {
  return (
    <div className="change">
      <span className="chip">Changed</span>
      {children && <p>{children}</p>}
      <p className="note-text">Before: {before.trim() || "nothing noted"}</p>
    </div>
  );
}
