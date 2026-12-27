import type { NotePart } from "../_lib/notes.ts";

export function Parts({ parts }: { parts: NotePart[] }) {
  return parts.map((part, index) => {
    if (part.kind === "text") return part.text;
    if (part.kind === "code") return <code key={index}>{part.text}</code>;
    if (part.kind === "strong") {
      return (
        <strong key={index}>
          <Parts parts={part.parts} />
        </strong>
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
