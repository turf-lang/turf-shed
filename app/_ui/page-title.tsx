"use client";

import { createContext, useContext } from "react";

/** How many channels have something unread. */
export const UnreadContext = createContext(0);

export function PageTitle({ children }: { children?: string }) {
  const unread = useContext(UnreadContext);
  return <title>{`${unread > 0 ? `(${unread}) ` : ""}${children ? `${children} | ` : ""}Shed`}</title>;
}
