import type { Message } from "../../src/message.ts";
import { parseBody } from "../_lib/chat.ts";
import { Parts } from "../_ui/parts.tsx";

type Props = { message: Pick<Message, "body" | "mentions">; viewer: string };

export function MessageBody({ message, viewer }: Props) {
  return parseBody(message.body, message.mentions).map((block, index) =>
    block.kind === "code" ? (
      <pre key={index} className="post-code" tabIndex={0}>
        <code>{block.text}</code>
      </pre>
    ) : (
      <p key={index} className="post-body">
        <Parts parts={block.parts} viewer={viewer} />
      </p>
    ),
  );
}
