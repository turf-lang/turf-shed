"use client";

import { createContext, useContext } from "react";
import type { ChannelNames } from "../_lib/channels.ts";
import type { SettingsSection } from "./settings.tsx";

/** What the pages need from the frame around them, so that they do not ask for it again. */
export type Viewer = {
  /** Null until it has loaded, and when it could not be. */
  name: string | null;
  isLoading: boolean;
  channels: ChannelNames[];
  /** Updates the sidebar at once, after a change to what it counts. */
  refresh: () => void;
  openSettings: (section: SettingsSection) => void;
};

export const ViewerContext = createContext<Viewer>({
  name: null,
  isLoading: true,
  channels: [],
  refresh: () => {},
  openSettings: () => {},
});

export const useViewer = () => useContext(ViewerContext);
