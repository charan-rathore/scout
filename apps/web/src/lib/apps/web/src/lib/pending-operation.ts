/** Retain the operation key after an uncertain response; edited inputs are a new operation. */
export class PendingOperation {
  private pending?: { identity: string; key: string };
  constructor(private newKey: () => string) {}
  clear() { this.pending = undefined; }
  async run<T>(input: unknown, send: (key: string) => Promise<T>): Promise<T> {
    const identity = JSON.stringify(input);
    if (this.pending?.identity !== identity) this.pending = { identity, key: this.newKey() };
    const pending = this.pending;
    const result = await send(pending.key);
    if (this.pending === pending) this.clear();
    return result;
  }
}
