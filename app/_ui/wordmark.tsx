import Link from "next/link";

export function Wordmark() {
  return (
    <Link className="wordmark" href="/">
      <span aria-hidden="true">🛖</span> Shed
    </Link>
  );
}
