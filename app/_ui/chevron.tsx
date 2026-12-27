import { Icon } from "./icon.tsx";

export function Chevron({ direction }: { direction: "left" | "right" }) {
  return <Icon name={direction} className="chevron" />;
}
