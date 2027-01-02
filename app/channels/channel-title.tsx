import { useRef, useState } from "react";
import { Chevron } from "../_ui/chevron.tsx";
import { copyLink } from "../_ui/context-menu.tsx";
import { FloatingMenu } from "../_ui/floating-menu.tsx";
import { Icon } from "../_ui/icon.tsx";

/** The channel's name, which opens what can be done with the channel. A phone has no right-click menu for that. */
export function ChannelTitle({ channel, rename }: { channel: string; rename: () => void }) {
  const button = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);
  const items = [
    { label: "Rename channel", icon: "edit", run: rename },
    { label: "Copy link", icon: "link", run: () => void copyLink(`/channels/${channel}`) },
  ] as const;
  return (
    <h1>
      <button
        ref={button}
        className="channel-title"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={() => setIsOpen(!isOpen)}
      >
        <span className="clipped">
          <span aria-hidden="true"># </span>
          {channel}
        </span>
        <Chevron direction="right" />
      </button>
      {isOpen && (
        <FloatingMenu anchor={button} label={`Channel ${channel}`} close={() => setIsOpen(false)}>
          {items.map(({ label, icon, run }) => (
            <button
              key={label}
              className="menu-item"
              role="menuitem"
              tabIndex={-1}
              onPointerMove={(event) => event.currentTarget.focus({ preventScroll: true })}
              onClick={() => {
                setIsOpen(false);
                run();
              }}
            >
              <Icon name={icon} />
              {label}
            </button>
          ))}
        </FloatingMenu>
      )}
    </h1>
  );
}
