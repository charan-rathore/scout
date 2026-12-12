/**
 * Sends writes one at a time, in the order they were made. Two requests in flight together can reach the server in
 * either order, and the older one would then overwrite the newer.
 */
export function writeQueue() {
  let tail: Promise<unknown> = Promise.resolve();
  let newest = 0;
  function inTurn<T>(work: () => Promise<T>): Promise<T> {
    const next = tail.then(work);
    tail = next.catch(() => undefined);
    return next;
  }
  /**
   * For a write that replaces everything, such as a whole selection: one still waiting when a newer one arrives is not
   * sent. Resolves to undefined, and never rejects, once a newer one has taken its place.
   */
  async function latest<T>(work: () => Promise<T>): Promise<T | undefined> {
    const mine = ++newest;
    try {
      const result = await inTurn(async () => (mine === newest ? work() : undefined));
      return mine === newest ? result : undefined;
    } catch (error) {
      if (mine === newest) throw error;
      return undefined;
    }
  }
  return { inTurn, latest };
}
