import Link from "../_ui/link.tsx";

export function MissingPane({ children, href }: { children: string; href: string }) {
  return (
    <div className="pane-empty">
      <p className="quiet">{children}</p>
      <Link className="button" href={href}>
        Go back
      </Link>
    </div>
  );
}
