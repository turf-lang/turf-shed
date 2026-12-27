import type { KeyboardEvent } from "react";
import { readPreferences } from "../_lib/use-preferences.ts";

/** Whether this key press sends what is typed, by the reader's own choice of what Enter does. */
export function isSendKey(event: KeyboardEvent): boolean {
  // While an input method is composing, Enter accepts a suggestion.
  if (event.key !== "Enter" || event.shiftKey || event.nativeEvent.isComposing) return false;
  if (event.ctrlKey || event.metaKey) return true;
  return readPreferences().enterSends && !matchMedia("(pointer: coarse)").matches;
}
