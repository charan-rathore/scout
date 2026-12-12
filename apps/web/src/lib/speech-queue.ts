/** Keep a single idle waiter so a second utterance cannot cancel the one just started. */
export function createSpeechQueue(whenIdle: (run: () => void) => () => void) {
  const pending: Array<() => void> = [];
  let cancel: (() => void) | undefined;
  const next = () => {
    if (cancel || !pending.length) return;
    cancel = whenIdle(() => {
      cancel = undefined;
      const run = pending.shift();
      try { run?.(); } finally { next(); }
    });
  };
  return {
    add(run: () => void) { pending.push(run); next(); },
    clear() { cancel?.(); cancel = undefined; pending.length = 0; },
  };
}
