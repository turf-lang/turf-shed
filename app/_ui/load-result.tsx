import type { ReactNode } from "react";
import type { ApiState } from "../_lib/use-api.ts";
import Link from "./link.tsx";
import { Message } from "./message.tsx";
import { PageTitle } from "./page-title.tsx";

type Props<T> = {
  result: ApiState<T>;
  children: (data: T) => ReactNode;
  /** Shown when there is nothing at this address. */
  missing?: ReactNode;
};

export function LoadResult<T>({ result, children, missing = <NotFoundMessage /> }: Props<T>) {
  if (result.status === "ready") return children(result.data);
  if (result.status === "loading") {
    return (
      <div className="loading" role="status">
        <PageTitle />
        <span className="visually-hidden">Loading</span>
        <div className="sheet" />
        <div className="sheet" />
      </div>
    );
  }

  switch (result.reason) {
    case "signed-out":
      return (
        <Message title="You’re signed out">
          <p className="quiet">Sign in again and you’ll come back to this page.</p>
          <button className="button primary" onClick={() => location.reload()}>
            Sign in again
          </button>
        </Message>
      );
    case "not-linked":
      return (
        <Message title="Your email isn’t linked yet">
          <p className="quiet">
            You signed in, but Shed doesn’t know which member you are. Ask the person who runs it to link your email.
          </p>
          <a className="button" href="/cdn-cgi/access/logout">
            Use another email
          </a>
        </Message>
      );
    case "not-found":
      return missing;
    case "unavailable":
      return (
        <Message title="This page didn’t load">
          <p className="quiet">Shed couldn’t be reached. Check your connection, then try again.</p>
          <button className="button primary" onClick={() => location.reload()}>
            Try again
          </button>
        </Message>
      );
  }
}

export function NotFoundMessage() {
  return (
    <Message title="Nothing here">
      <p className="quiet">The link may be wrong, or it may lead to a draft that was discarded or isn’t yours.</p>
      <Link className="button primary" href="/handoffs">
        All handoffs
      </Link>
    </Message>
  );
}
