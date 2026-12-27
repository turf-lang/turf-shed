const ACTIVITY = ["pointerdown", "pointermove", "keydown", "wheel"] as const;

/** Hears every sign that someone is using the page. Returns how to stop. */
export function listenForActivity(onActivity: () => void): () => void {
  for (const type of ACTIVITY) document.addEventListener(type, onActivity, { capture: true, passive: true });
  return () => {
    for (const type of ACTIVITY) document.removeEventListener(type, onActivity, { capture: true });
  };
}
