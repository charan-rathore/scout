import { useEffect, useState } from "react";
import { play } from "../lib/sound";
import type { Storyboard } from "@scout/contracts";
import { api } from "../lib/api";
import { download, zip } from "../lib/zip";

/** Which shots have a still, and the one batch that paints the rest. `painting` is the shot being painted now, from the batch or a single redo. */
export function useStoryboardImages(board: Storyboard | null) {
  const id = board?.investigationId;
  const draft = board?.id;
  const [images, setImages] = useState<{ draft: string; available: boolean; ready: number[] }>();
  const [batch, setBatch] = useState<{ draft: string; busy: boolean; painting?: number; error?: string }>();
  useEffect(() => {
    if (!id || !draft) return;
    const controller = new AbortController();
    api.storyboardImages(id, draft, controller.signal).then((result) => {
      if (!controller.signal.aborted) setImages({ draft, ...result });
    }, () => {
      if (!controller.signal.aborted) setImages({ draft, available: false, ready: [] });
    });
    return () => controller.abort();
  }, [id, draft]);

  const status = images?.draft === draft ? images : undefined;
  const currentBatch = batch?.draft === draft ? batch : undefined;
  function markReady(shot: number) {
    setImages((state) => state && state.draft === draft && !state.ready.includes(shot)
      ? { ...state, ready: [...state.ready, shot] } : state);
  }

  async function paint(shots: number[]) {
    if (!board || !status?.available || currentBatch?.busy) return;
    for (const n of shots) {
      setBatch({ draft: board.id, busy: true, painting: n });
      try {
        await api.generateImage(board.investigationId, board.id, n);
        markReady(n);
        play("flip", 0.6);
      } catch (e) {
        setBatch({ draft: board.id, busy: false, error: `Shot ${n}. ${e instanceof Error ? e.message : "Could not make its picture."}` });
        return;
      }
    }
    setBatch({ draft: board.id, busy: false });
  }

  const missing = board ? [...board.shots].sort((a, b) => a.n - b.n).map(({ n }) => n).filter((n) => !status?.ready.includes(n)) : [];
  return {
    status,
    batch: currentBatch,
    missing,
    markReady,
    generateMissing: () => paint(missing),
    generateOne: (n: number) => paint([n]),
    /** The server dropped this shot's picture (its words changed), so forget it here and make a new one. */
    redraw: (n: number) => {
      setImages((state) => state && state.draft === draft ? { ...state, ready: state.ready.filter((shot) => shot !== n) } : state);
      return paint([n]);
    },
  };
}

export type StoryboardImages = ReturnType<typeof useStoryboardImages>;

/** The saved stills for the shots that have one, as object URLs. A shot without a still shows its visual direction instead. */
export function useStills(board: Storyboard | null, ready: number[] | undefined) {
  const [urls, setUrls] = useState<Record<number, string>>({});
  const key = board ? `${board.id}:${[...(ready ?? [])].sort().join(",")}` : "";
  useEffect(() => {
    if (!board) return;
    const controller = new AbortController();
    const made: string[] = [];
    setUrls({});
    for (const n of ready ?? []) {
      api.storyboardImage(board.investigationId, board.id, n, controller.signal).then((blob) => {
        if (controller.signal.aborted) return;
        const url = URL.createObjectURL(blob);
        made.push(url);
        setUrls((now) => ({ ...now, [n]: url }));
      }, () => undefined);
    }
    return () => {
      controller.abort();
      made.forEach((url) => URL.revokeObjectURL(url));
    };
    // `key` stands for the board and the set of ready stills
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return urls;
}

const extension: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export function DownloadStoryboard({ board, ready, label = "Download storyboard" }: { board: Storyboard; ready?: number[]; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function save() {
    if (!ready) return;
    setError("");
    setBusy(true);
    try {
      const frames = await Promise.all(ready.map(async (n) => {
        const blob = await api.storyboardImage(board.investigationId, board.id, n);
        const ext = extension[blob.type];
        if (!ext) throw new Error(`Shot ${n} has an unsupported image format.`);
        return { path: `shot-${n}.${ext}`, content: new Uint8Array(await blob.arrayBuffer()) };
      }));
      api.memoryDid({ action: "downloaded", what: "a storyboard with its pictures" });
      download(`storyboard-revision-${board.revision}.zip`, zip([{ path: "storyboard.json", content: JSON.stringify(board, null, 2) }, ...frames]));
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <button className="text-link" type="button" disabled={busy || !ready} onClick={() => void save()}>{busy ? "Packing storyboard…" : label}</button>
      {!!error && <p className="creative-error" role="alert">{error}</p>}
    </>
  );
}
