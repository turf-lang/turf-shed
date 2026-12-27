import Link from "next/link";

export function HomeLink() {
  return (
    <Link className="home-link" href="/" aria-label="Shed, home">
      <span aria-hidden="true">🛖</span>
    </Link>
  );
}
