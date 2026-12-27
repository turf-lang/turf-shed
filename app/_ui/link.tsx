import NextLink from "next/link";
import type { ComponentProps } from "react";

/** Next.js would load every link in view before anyone chooses it, and each of those counts as a request to the Worker. */
export default function Link(props: Omit<ComponentProps<typeof NextLink>, "prefetch">) {
  return <NextLink {...props} prefetch={false} />;
}
