const KEY = "last-channel";

// Browsers can refuse storage altogether, and chat should still open.
export function lastChannel(): string {
  try {
    return localStorage.getItem(KEY) ?? "general";
  } catch {
    return "general";
  }
}

export function rememberChannel(name: string) {
  try {
    localStorage.setItem(KEY, name);
  } catch {}
}
