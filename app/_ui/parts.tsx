import { Fragment } from "react";
import { REMOVED } from "../../src/leak.ts";
import type { NotePart } from "../_lib/notes.ts";
import { whoIs } from "../_lib/people.ts";
import { type Target, targetPath } from "../_lib/references.ts";
import Link from "./link.tsx";
import { Profile, usePeople } from "./people.tsx";

type Props = { parts: NotePart[]; viewer?: string; target?: Target | null };

/** `viewer` sets apart the mentions of the person reading. Only the reference to `target` is a link. */
export function Parts({ parts, viewer, target }: Props) {
  const { people } = usePeople();
  return parts.map((part, index) => {
    if (part.kind === "text") return <WithGaps key={index} text={part.text} />;
    if (part.kind === "code") {
      return (
        <code key={index}>
          <WithGaps text={part.text} />
        </code>
      );
    }
    if (part.kind === "mention") {
      const name = part.text.slice(1);
      const isViewer = name.toLowerCase() === viewer?.toLowerCase();
      return (
        <Profile key={index} who={whoIs(people, name)} className="mention" isMarked={isViewer}>
          {part.text}
        </Profile>
      );
    }
    if (part.kind === "reference") {
      if (part.to.kind !== target?.kind || part.to.id !== target.id) return part.text;
      return (
        <Link key={index} className="mention" href={targetPath(target)}>
          {part.text}
        </Link>
      );
    }
    if ("parts" in part) {
      const Tag = part.kind;
      return (
        <Tag key={index}>
          <Parts parts={part.parts} viewer={viewer} target={target} />
        </Tag>
      );
    }
    const href = part.kind === "named-link" ? part.href : part.text;
    return (
      <a key={index} href={href} title={part.kind === "named-link" ? href : undefined} target="_blank" rel="noreferrer">
        {part.text}
      </a>
    );
  });
}

/** Sets apart what stands where a leaked key was. */
export function WithGaps({ text }: { text: string }) {
  return text.split(REMOVED).map((piece, index) => (
    <Fragment key={index}>
      {index > 0 && <span className="removed">{REMOVED}</span>}
      {piece}
    </Fragment>
  ));
}
