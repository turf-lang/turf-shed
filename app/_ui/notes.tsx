import type { NoteBlock } from "../_lib/notes.ts";
import { parseNotes } from "../_lib/notes.ts";
import { Parts } from "./parts.tsx";

export function Notes({ text }: { text: string }) {
  return (
    <div className="notes">
      <Blocks blocks={parseNotes(text)} />
    </div>
  );
}

function Blocks({ blocks }: { blocks: NoteBlock[] }) {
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
          <Blocks blocks={item} />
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
        <Parts parts={block.parts} />
      </Tag>
    );
  });
}
