import type { NotePart } from "../_lib/notes.ts";

/** `viewer` sets apart the mentions of the person reading. */
export function Parts({ parts, viewer }: { parts: NotePart[]; viewer?: string }) {
  return parts.map((part, index) => {
    if (part.kind === "text") return part.text;
    if (part.kind === "code") return <code key={index}>{part.text}</code>;
    if (part.kind === "mention") {
      const isViewer = part.text.slice(1).toLowerCase() === viewer?.toLowerCase();
      return (
        <span key={index} className="mention" data-viewer={isViewer || undefined}>
          {part.text}
        </span>
      );
    }
    if ("parts" in part) {
      const Tag = part.kind;
      return (
        <Tag key={index}>
          <Parts parts={part.parts} viewer={viewer} />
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
