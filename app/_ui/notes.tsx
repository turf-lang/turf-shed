import type { NoteBlock } from "../_lib/notes.ts";
import { parseNotes } from "../_lib/notes.ts";
import type { Target } from "../_lib/references.ts";
import { Code } from "./code.tsx";
import { Parts } from "./parts.tsx";

type Reader = {
  viewer?: string;
  /** The one reference that is shown as a link. */
  target?: Target | null;
};

type Props = Reader & { text: string; mentions?: string[]; className?: string };

export function Notes({ text, mentions, className = "notes", ...reader }: Props) {
  return (
    <div className={className}>
      <Blocks blocks={parseNotes(text, mentions)} {...reader} />
    </div>
  );
}

function Blocks({ blocks, ...reader }: Reader & { blocks: NoteBlock[] }) {
  return blocks.map((block, index) => {
    if (block.kind === "code") {
      return (
        <pre key={index} className="post-code" tabIndex={0}>
          <code>
            <Code text={block.text} language={block.language} />
          </code>
        </pre>
      );
    }
    if (block.kind === "list") {
      const items = block.items.map((item, at) => (
        <li key={at}>
          <Blocks blocks={item} {...reader} />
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
        <Parts parts={block.parts} {...reader} />
      </Tag>
    );
  });
}
