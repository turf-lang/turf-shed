import { Chevron } from "./chevron.tsx";
import Link from "./link.tsx";

export function BackLink({ href = "/handoffs", children = "All handoffs" }: { href?: string; children?: string }) {
  return (
    <Link className="back" href={href}>
      <Chevron direction="left" />
      {children}
    </Link>
  );
}
