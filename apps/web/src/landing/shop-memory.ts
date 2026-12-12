/**
 * Shop memory: answers to shop lookups, kept on this device for a day.
 *
 * Asking about the same shop again (same words, or the same Maps link) answers at once from here: no wait, no provider
 * spend. After a day the entry is dropped, because what sells on a street moves with festivals, weather and rivals.
 * It holds public listing data only (the report and the move), never anything the owner said.
 */
import { savedMoveFor } from "./weekly-move-recovery";

export const DAY_MS = 24 * 60 * 60_000;
const KEY = "scout.shopMemory.v1";
const MAX = 12;

export type Remembered<R, M> = { query: string; at: number; report: R; move: M };

type Store = Pick<Storage, "getItem" | "setItem">;

function read<R, M>(store: Store, now: number): Remembered<R, M>[] {
  try {
    const all = JSON.parse(store.getItem(KEY) ?? "[]") as Remembered<R, M>[];
    return Array.isArray(all) ? all.filter((e) => e && typeof e.at === "number" && now - e.at < DAY_MS) : [];
  } catch { return []; }
}

/** The answer for these words if it is less than a day old, else null. Expired entries are dropped on the way. */
export function recall<R, M>(query: string, store: Store | undefined = globalThis.localStorage, now = Date.now()): Remembered<R, M> | null {
  if (!store) return null;
  const fresh = read<R, M>(store, now);
  try { store.setItem(KEY, JSON.stringify(fresh)); } catch { /* storage full or off */ }
  for (const e of fresh) { const hit = savedMoveFor(e, query); if (hit) return hit; }
  return null;
}

/** The newest answer this device kept that passes `is`, for a caller that knows the shop but not the words it was asked by. */
export function recallWhere<R, M>(is: (report: R) => boolean, store: Store | undefined = globalThis.localStorage, now = Date.now()): Remembered<R, M> | null {
  if (!store) return null;
  return read<R, M>(store, now).find((e) => e.report && is(e.report)) ?? null;
}

/** Keep this answer for a day; newest first, at most a dozen shops. */
export function remember<R, M>(entry: Remembered<R, M>, store: Store | undefined = globalThis.localStorage, now = Date.now()): void {
  if (!store) return;
  const rest = read<R, M>(store, now).filter((e) => !savedMoveFor(e, entry.query));
  try { store.setItem(KEY, JSON.stringify([entry, ...rest].slice(0, MAX))); } catch { /* storage full or off */ }
}

/** "2 hours ago", "just now": how old the remembered answer is, for the line that offers a fresh look. */
export function ageOf(at: number, now = Date.now()): { en: string; hi: string } {
  const min = Math.max(0, Math.round((now - at) / 60_000));
  if (min < 2) return { en: "just now", hi: "अभी-अभी" };
  if (min < 60) return { en: `${min} minutes ago`, hi: `${min} मिनट पहले` };
  const h = Math.round(min / 60);
  return { en: `${h} hour${h > 1 ? "s" : ""} ago`, hi: `${h} घंटे पहले` };
}
