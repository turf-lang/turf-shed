import { Chevron } from "./chevron.tsx";
import Link from "./link.tsx";

export function BackLink() {
  return (
    <Link className="back" href="/handoffs">
      <Chevron direction="left" />
      All handoffs
    </Link>
  );
}
