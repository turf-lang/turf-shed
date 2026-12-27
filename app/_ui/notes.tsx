import type { NoteBlock } from "../_lib/notes.ts";
import { parseNotes } from "../_lib/notes.ts";
import { Parts } from "./parts.tsx";

type Props = { text: string; mentions?: string[]; viewer?: string; className?: string };

export function Notes({ text, mentions, viewer, className = "notes" }: Props) {
  return (
    <div className={className}>
      <Blocks blocks={parseNotes(text, mentions)} viewer={viewer} />
    </div>
  );
}

function Blocks({ blocks, viewer }: { blocks: NoteBlock[]; viewer?: string }) {
  return blocks.map((block, index) => {
    if (block.kind === "code") {
      return (
        <pre key={index} className="post-code" tabIndex={0}>
          <code>{block.text}</code>
        </pre>
      );
    }
    if (block.kind === "list") {
      const items = block.items.map((item, at) => (
        <li key={at}>
          <Blocks blocks={item} viewer={viewer} />
        </li>
      ));
      return block.start === null ? (
        <ul key={index}>{items}</ul>
      ) : (
        <ol key={index} start={block.start}>
          {items}
        </ol>
      );
    }
    const Tag = block.kind === "heading" ? "h3" : "p";
    return (
      <Tag key={index}>
        <Parts parts={block.parts} viewer={viewer} />
      </Tag>
    );
  });
}
