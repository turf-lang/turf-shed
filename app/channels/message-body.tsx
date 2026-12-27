import type { Message } from "../../src/message.ts";
import { labelOf } from "../_lib/agents.ts";
import { targetOf } from "../_lib/references.ts";
import { Notes } from "../_ui/notes.tsx";

export function MessageBody({ message, viewer }: { message: Message; viewer: string }) {
  return (
    <Notes
      className="notes post-body"
      text={message.body}
      mentions={[...message.mentions, ...message.mentionedAgents.map(labelOf)]}
      viewer={viewer}
      target={targetOf(message)}
    />
  );
}
