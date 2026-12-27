import { useSyncExternalStore } from "react";
import { createDevice, LOADING } from "./device.ts";

/** What the settings and "For you" share, so that both always say the same. */
export const device = createDevice();

export const useDevice = () => useSyncExternalStore(device.listen, device.read, () => LOADING);
