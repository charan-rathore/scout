import { describe, it, expect } from 'vitest';
import { PendingOperation } from '../src/lib/pending-operation.js';
describe('uncertain response retry', () => {
  it('retains key and original unchanged request, clears only after success', async () => {
    let seq = 0; const p = new PendingOperation(() => `key-${++seq}`); const keys: string[] = [];
    const input = { project: 'a', operation: 'create', text: 'sunscreen', captureId: 'capture-a', maxCalls: 1 };
    await expect(p.run(input, async (key) => { keys.push(key); throw Error('lost response'); })).rejects.toThrow();
    await p.run({ ...input }, async (key) => { keys.push(key); return 'ok'; });
    await p.run(input, async (key) => { keys.push(key); });
    expect(keys).toEqual(['key-1','key-1','key-2']);
  });
  it.each(['text','captureId','maxCalls','baseRevision','project','operation'])('edited %s is a new operation', async (field) => {
    let seq = 0; const p = new PendingOperation(() => `key-${++seq}`); const keys: string[] = [];
    const input = { project:'a', operation:'revise', text:'x', captureId:'a', maxCalls:1, baseRevision:1 };
    await p.run(input, async (key) => { keys.push(key); throw Error(); }).catch(() => {});
    await p.run({ ...input, [field]: 'different' }, async (key) => { keys.push(key); });
    expect(keys).toEqual(['key-1','key-2']);
  });
  it('explicit new investigation discards pending operation', async () => {
    let seq=0;const p=new PendingOperation(()=>`${++seq}`);const keys:string[]=[];
    await p.run('same',async(k)=>{keys.push(k);throw Error();}).catch(()=>{});p.clear();
    await p.run('same',async(k)=>{keys.push(k);});expect(keys).toEqual(['1','2']);
  });
});
