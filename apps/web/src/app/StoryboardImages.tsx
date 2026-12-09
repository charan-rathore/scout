import { useEffect, useState } from "react";
import { play } from "../lib/sound";
import type { Storyboard, StoryShot } from "@scout/contracts";
import { api } from "../lib/api";
import { download, zip } from "../lib/zip";
import { StepMark } from "./RenderPanel";

export function useStoryboardImages(board: Storyboard | null) {
  const id = board?.investigationId;
  const draft = board?.id;
  const [images, setImages] = useState<{ draft: string; available: boolean; ready: number[] }>();
  const [batch, setBatch] = useState<{ draft: string; busy: boolean; error?: string }>();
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

  async function generateMissing() {
    if (!board || !status?.available || currentBatch?.busy) return;
    setBatch({ draft: board.id, busy: true });
    for (const { n } of board.shots) {
      if (status.ready.includes(n)) continue;
      try {
        await api.generateImage(board.investigationId, board.id, n);
        markReady(n);
        play("flip", 0.6);
      } catch (e) {
        setBatch({ draft: board.id, busy: false, error: `Shot ${n}. ${e instanceof Error ? e.message : "Could not generate its image."}` });
        return;
      }
    }
    setBatch({ draft: board.id, busy: false });
  }

  return { status, batch: currentBatch, markReady, generateMissing };
}

export function ShotImage({ board, shot, available, ready, onReady, batchBusy }: {
  board: Storyboard;
  shot: StoryShot;
  available: boolean;
  ready: boolean;
  batchBusy?: boolean;
  onReady: (shot: number) => void;
}) {
  const id = board.investigationId;
  const draft = board.id;
  const n = shot.n;
  const [url, setUrl] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => {
    if (!ready) return;
    const controller = new AbortController();
    let objectUrl: string | undefined;
    api.storyboardImage(id, draft, n, controller.signal).then((blob) => {
      if (controller.signal.aborted) return;
      objectUrl = URL.createObjectURL(blob);
      setUrl(objectUrl);
    }, (error: Error) => {
      if (!controller.signal.aborted) setError(error.message);
    });
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id, draft, n, ready]);

  async function generate() {
    setError("");
    setBusy(true);
    try {
      await api.generateImage(id, draft, n);
      onReady(n);
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (!available && !ready) return null;
  return (
    <div className="creative-shot-image">
      {url && <figure><img src={url} alt={shot.visual} width={720} height={1280} /><figcaption>AI-generated still</figcaption></figure>}
      {ready && !url && !error && <p role="status">Loading still…</p>}
      {available && !ready && (
        <button className="btn btn-quiet" type="button" aria-label={`Generate image for shot ${n}`} disabled={busy || batchBusy} onClick={() => void generate()}>
          {busy ? "Generating image…" : "Generate image"}
        </button>
      )}
      {!!error && <p className="creative-error" role="alert">{error}</p>}
    </div>
  );
}

const extension: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

export function DownloadStoryboard({ board, ready }: { board: Storyboard; ready?: number[] }) {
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
      download(`storyboard-revision-${board.revision}.zip`, zip([{ path: "storyboard.json", content: JSON.stringify(board, null, 2) }, ...frames]));
    } catch (error) {
      setError((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="sb-download">
      <button className="text-link" type="button" disabled={busy || !ready} onClick={() => void save()}>{busy ? "Packing storyboard…" : "Download storyboard"}</button>
      {!!error && <p className="creative-error" role="alert">{error}</p>}
    </div>
  );
}

/** The first step of the path to a video: a still for every shot. The button is here only while this is the step to do. */
export function ImagesStep({ board, images }: { board: Storyboard; images: ReturnType<typeof useStoryboardImages> }) {
  const { status, batch } = images;
  const total = board.shots.length;
  const done = !!status?.available && status.ready.length >= total;
  const now = !!status?.available && !done;
  return (
    <li className={`sb-step ${done ? "is-done" : now ? "is-now" : "is-locked"}`}>
      <h3><StepMark state={done ? "done" : now ? "now" : "locked"} />Images</h3>
      {!status && <p role="status">Checking which images are ready…</p>}
      {status && !status.available && <p>Image generation isn’t set up on this server yet.</p>}
      {status?.available && <p role="status">{done ? `All ${total} images are ready.` : `${status.ready.length} of ${total} images ready.`}</p>}
      {now && (
        <button className="btn btn-primary" type="button" disabled={batch?.busy} onClick={() => void images.generateMissing()}>
          {batch?.busy ? "Generating images…" : status.ready.length ? "Generate remaining images" : "Generate storyboard images"}
        </button>
      )}
      {batch?.error && <p className="creative-error" role="alert">{batch.error}</p>}
    </li>
  );
}
