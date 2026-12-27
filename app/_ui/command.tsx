import { useState } from "react";
import { Icon } from "./icon.tsx";

/** Text to paste somewhere else. `label` names it for someone who hears the button instead of seeing it. */
export function Command({ text, label = "the command" }: { text: string; label?: string }) {
  const [outcome, setOutcome] = useState<"copied" | "failed" | null>(null);

  function copy() {
    navigator.clipboard.writeText(text).then(
      () => setOutcome("copied"),
      () => setOutcome("failed"),
    );
  }

  return (
    <div>
      <div className="command">
        <code>{text}</code>
        <button type="button" className="icon-button" aria-label={`Copy ${label}`} title="Copy" onClick={copy}>
          <Icon name={outcome === "copied" ? "check" : "copy"} />
        </button>
      </div>
      <span role="status" className={outcome === "failed" ? "quiet" : "visually-hidden"}>
        {outcome === "copied" && "Copied"}
        {outcome === "failed" && "That didn’t copy. Select the text instead."}
      </span>
    </div>
  );
}
