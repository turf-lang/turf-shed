import type { Message } from "../../src/message.ts";
import { targetOf } from "../_lib/references.ts";
import { Notes } from "../_ui/notes.tsx";

export function MessageBody({ message, viewer }: { message: Message; viewer: string }) {
  return (
    <Notes
      className="notes post-body"
      text={message.body}
      mentions={message.mentions}
      viewer={viewer}
      target={targetOf(message)}
    />
  );
}
