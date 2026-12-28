import type { Message } from "../../src/message.ts";
import { labelOf } from "../_lib/agents.ts";
import { targetOf } from "../_lib/references.ts";
import { Notes } from "../_ui/notes.tsx";
import { MessageImages } from "./message-images.tsx";

export function MessageBody({ message, viewer }: { message: Message; viewer: string }) {
  return (
    <>
      {!message.isOnlyImages && (
        <Notes
          className="notes post-body"
          text={message.body}
          mentions={[...message.mentions, ...message.mentionedAgents.map(labelOf)]}
          viewer={viewer}
          target={targetOf(message)}
        />
      )}
      <MessageImages message={message} />
    </>
  );
}
