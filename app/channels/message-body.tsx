import { parseBody } from "../_lib/chat.ts";
import { Parts } from "../_ui/parts.tsx";

export function MessageBody({ text }: { text: string }) {
  return parseBody(text).map((block, index) =>
    block.kind === "code" ? (
      <pre key={index} className="post-code" tabIndex={0}>
        <code>{block.text}</code>
      </pre>
    ) : (
      <p key={index} className="post-body">
        <Parts parts={block.parts} />
      </p>
    ),
  );
}
