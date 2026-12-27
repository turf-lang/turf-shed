/** Loads again when there is news, one request at a time. News that comes while it is not ready, or while it is loading,
 * leads to one more load. */
export function createFollower(load: (signal: AbortSignal) => Promise<void>, isReady: () => boolean) {
  let hasNews = false;
  let running: AbortController | null = null;

  /** Does nothing without news. */
  async function catchUp() {
    if (running) return;
    const controller = (running = new AbortController());
    while (hasNews && isReady() && !controller.signal.aborted) {
      hasNews = false;
      try {
        await load(controller.signal);
      } catch {
        hasNews = true;
        break;
      }
    }
    if (running === controller) running = null;
  }

  return {
    catchUp,
    hear() {
      hasNews = true;
      return catchUp();
    },
    /** Drops what is loading, and remembers that it is still to be loaded. */
    interrupt() {
      if (!running) return;
      running.abort();
      running = null;
      hasNews = true;
    },
  };
}
