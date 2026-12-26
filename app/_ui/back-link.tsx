import Link from "next/link";
import { Chevron } from "./chevron.tsx";

export function BackLink() {
  return (
    <Link className="back" href="/">
      <Chevron direction="left" />
      All handoffs
    </Link>
  );
}
