/** An offline answer is useful only for the same shop query. Maps URLs can contain case-sensitive identifiers. */
export function savedMoveFor<T extends { query: string }>(saved: T | null, query: string): T | null {
  if (typeof saved?.query !== "string") return null;
  const normalize = (value: string) => {
    const trimmed = value.trim();
    return /^(?:https?:|www\.)/i.test(trimmed) ? trimmed : trimmed.normalize("NFC").replace(/\s+/g, " ").toLowerCase();
  };
  const current = normalize(query);
  return current && normalize(saved.query) === current ? saved : null;
}

/** A superseded lookup or closed page must not start another lookup when the network returns. */
export function retryMoveWhenOnline(target: EventTarget, signal: AbortSignal, retry: () => void): void {
  target.addEventListener("online", retry, { once: true, signal });
}
