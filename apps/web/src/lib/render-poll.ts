import type { RenderJobView } from "./api";

export function pollRenderJob(
  read: (signal: AbortSignal) => Promise<{ job: RenderJobView }>,
  publish: (job: RenderJobView) => void,
) {
  const controller = new AbortController();
  const { signal } = controller;
  let timer: ReturnType<typeof setTimeout>;

  async function poll() {
    let update;
    try {
      update = await read(signal);
    } catch {
      // A transient status failure should leave the current progress visible.
    }
    if (signal.aborted) return;
    if (update) {
      publish(update.job);
      if (update.job.status !== "queued" && update.job.status !== "running") return;
    }
    if (!signal.aborted) timer = setTimeout(poll, 2000);
  }

  timer = setTimeout(poll, 2000);
  return () => {
    clearTimeout(timer);
    controller.abort();
  };
}
