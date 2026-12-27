import type { Message } from "../../src/message.ts";
import { Notes } from "../_ui/notes.tsx";

type Props = { message: Pick<Message, "body" | "mentions">; viewer: string };

export function MessageBody({ message, viewer }: Props) {
  return <Notes className="notes post-body" text={message.body} mentions={message.mentions} viewer={viewer} />;
}
