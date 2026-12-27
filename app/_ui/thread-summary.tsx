import type { Message } from "../../src/message.ts";
import { plainText } from "../_lib/notes.ts";
import { threadSubject } from "../_lib/threads.ts";
import Link from "./link.tsx";
import { Name, Writer } from "./people.tsx";

export function ThreadSummary({ thread }: { thread: Message }) {
  const { channel, id, replyCount } = thread;
  const replies = replyCount === 1 ? "1 reply" : `${replyCount || "No"} replies`;
  return (
    <p>
      <Link className="thread-link" href={`/channels/${encodeURIComponent(channel)}/${id}`}>
        {threadSubject(thread) ?? "Open the thread"}
      </Link>
      <br />
      <span className="quiet">
        {replies} in #{channel}, started by <Writer of={thread} />
      </span>
    </p>
  );
}

/** For a form that starts from the thread. */
export function ThreadPreview({ thread }: { thread: Message }) {
  return (
    <div className="decision-source">
      <span className="quiet">
        From a thread in #{thread.channel}, started by {thread.agent ?? <Name of={thread.author} />}
      </span>
      {threadSubject(thread) && <p>{plainText(thread.body)}</p>}
    </div>
  );
}
