import type { ScoutEvent } from "@scout/contracts";

type Listener = (e: ScoutEvent) => void;

/**
 * In-process fan-out of run events per investigation. Events are a progress hint;
 * the authoritative state is always GET /v1/investigations/:id. On reconnect the
 * client refetches state instead of assuming it saw every event.
 */
export class EventBus {
  private listeners = new Map<string, Set<Listener>>();
  private recent = new Map<string, ScoutEvent[]>();

  publish(e: ScoutEvent) {
    const buf = this.recent.get(e.investigationId) ?? [];
    buf.push(e);
    if (buf.length > 200) buf.splice(0, buf.length - 200);
    this.recent.set(e.investigationId, buf);
    for (const l of this.listeners.get(e.investigationId) ?? []) l(e);
  }

  subscribe(investigationId: string, l: Listener): () => void {
    const set = this.listeners.get(investigationId) ?? new Set();
    set.add(l);
    this.listeners.set(investigationId, set);
    return () => set.delete(l);
  }

  since(investigationId: string, runId: string | undefined, afterSequence: number) {
    return (this.recent.get(investigationId) ?? []).filter((e) => (!runId || e.runId === runId) && e.sequence > afterSequence);
  }
}
