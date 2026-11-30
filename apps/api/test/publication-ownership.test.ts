import { describe, it, expect } from 'vitest';
import { PGlite } from '@electric-sql/pglite';
import { readFileSync } from 'node:fs';
import { MemoryStore, SqlStore, Rewind, coreMigrationSql, pgliteClient, type RewindStore } from '@scout/rewind';
import { ReplayProvider, type ReplayFixture, type ResearchProvider } from '@scout/research';
import { buildApp, MemoryCaptures } from '../src/app.js';
const fixture: ReplayFixture = JSON.parse(readFileSync(new URL('../../../packages/research/fixtures/synthetic-sunscreen.json', import.meta.url), 'utf8'));
const A = { 'x-scout-project': 'owner_project' }, B = { 'x-scout-project': 'other_project' };
const text = 'Find similar sunscreen ads and customer white cast complaints';
async function setup(kind: string) {
  let db: PGlite | undefined;
  let store: RewindStore;
  if (kind === 'memory') store = new MemoryStore();
  else { db = new PGlite(); await db.exec(coreMigrationSql()); store = new SqlStore(pgliteClient(db as never)); }
  const rw = new Rewind(store);
  let release!: () => void;
  const gate = new Promise<void>((r) => release = r);
  const signals: AbortSignal[] = [];
  const replay = new ReplayProvider(fixture);
  const provider: ResearchProvider = { name: 'gated-local', mode: 'replay', async run(kind, scope, signal) { signals.push(signal); await gate; return replay.run(kind, scope, signal); } };
  const work: Promise<unknown>[] = [];
  const app = await buildApp({ rewind: rw, provider, captures: new MemoryCaptures(), storeKind: kind, background: (p) => work.push(p) });
  const reader = await buildApp({ rewind: new Rewind(db ? new SqlStore(pgliteClient(db as never)) : store), provider: replay, captures: new MemoryCaptures(), storeKind: kind });
  const create = (headers: typeof A, key: string) => app.inject({ method: 'POST', url: '/v1/investigations', headers, payload: { text, idempotencyKey: key } });
  return { db, store, rw, app, reader, signals, work, create, release, async close() { release(); await Promise.allSettled(work); await app.close(); await reader.close(); await db?.close(); } };
}
describe.each(['memory', 'PGlite'])('PR30 qualification %s', (kind) => {
  it('project cancellation controls and result publication boundary', async () => {
    const s = await setup(kind);
    try {
      const owner = (await s.create(A, 'owner-start-key')).json();
      await s.create(B, 'other-start-key');
      const id = owner.run.id;
      const wrong = await s.app.inject({ method: 'POST', url: `/v1/runs/${id}/cancel`, headers: B });
      expect(wrong.statusCode).toBe(404);
      expect((await s.store.getRun(id))!.status).toBe('running');
      expect(s.signals.some((sig) => sig.aborted)).toBe(false);
      expect((await s.app.inject({ method: 'POST', url: '/v1/runs/missing_run/cancel', headers: A })).statusCode).toBe(404);
      const scope = owner.revision.scope;
      const result = await new ReplayProvider(fixture).run('comparable_ads', scope, new AbortController().signal);
      const before = (await s.store.taskResults(owner.investigation.id)).length;
      let error: string | null = null;
      try { await s.rw.publishTaskResult('other_project', id, { kind: 'comparable_ads', cacheKey: 'wrong-project-publication', ok: true, evidence: result.evidence }); }
      catch (e) { error = (e as { code: string }).code; }
      const wrongResults = (await s.store.taskResults(owner.investigation.id)).length - before;
      const wrongEvidence = (await s.store.getEvidence('other_project', (await s.store.taskResults(owner.investigation.id)).flatMap((r) => r.evidenceIds))).length;
      const stored = await s.rw.publishTaskResult('owner_project', id, { kind: 'comparable_ads', cacheKey: 'owner-positive', ok: true, evidence: result.evidence });
      expect(stored).toHaveLength(result.evidence.length);
      expect(stored.length).toBeGreaterThan(0);
      expect(await s.store.getEvidence('owner_project', stored.map((e) => e.id))).toHaveLength(stored.length);
      expect((await s.store.taskResults(owner.investigation.id)).some((r) => r.cacheKey === 'owner-positive')).toBe(true);
      await expect(s.rw.publishTaskResult('owner_project', 'missing_run', { kind: 'comparable_ads', cacheKey: 'missing-run', ok: true, evidence: result.evidence })).rejects.toMatchObject({ code: 'not_found' });
      const own = await s.app.inject({ method: 'POST', url: `/v1/runs/${id}/cancel`, headers: A });
      expect(own.statusCode).toBe(200);
      expect(own.json().run.status).toBe('cancelled');
      expect(s.signals.some((sig) => sig.aborted)).toBe(true);
      const finalCount = (await s.store.taskResults(owner.investigation.id)).length;
      await expect(s.rw.publishTaskResult('owner_project', id, { kind: 'comparable_ads', cacheKey: 'closed-run', ok: true, evidence: result.evidence })).rejects.toMatchObject({ code: 'run_closed' });
      expect(await s.store.taskResults(owner.investigation.id)).toHaveLength(finalCount);
      console.log(JSON.stringify({ kind, wrongCancel: wrong.statusCode, ownCancel: own.statusCode, publicationError: error, wrongResults, wrongEvidence }));
      expect.soft(error).toBe('not_found');
      expect.soft(wrongResults).toBe(0);
      expect.soft(wrongEvidence).toBe(0);
    } finally { await s.close(); }
  });
});
