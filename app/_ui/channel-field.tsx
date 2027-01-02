import { useId } from "react";
import type { ChannelNames } from "../_lib/channels.ts";
import { Select } from "./select.tsx";

type Props = { channel: string; setChannel: (channel: string) => void; channels: ChannelNames[] };

/** Where a decision or a known issue without a thread is talked about. */
export function ChannelField({ channel, setChannel, channels }: Props) {
  const id = useId();
  return (
    <div className="field">
      <label htmlFor={id}>Where should it be discussed?</label>
      <Select
        id={id}
        value={channel}
        onChange={setChannel}
        options={channels.map(({ name }) => [name, `#${name}`])}
        describedBy={`${id}-hint`}
      />
      <p id={`${id}-hint`} className="quiet">
        This starts a thread there.
      </p>
    </div>
  );
}
