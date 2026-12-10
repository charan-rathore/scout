import { useEffect, useState, type ChangeEvent } from "react";
import { api, type BusinessPhotoState } from "../lib/api";
import { photoData } from "../lib/photo-data";

function Thumb({ id, label }: { id: string; label: string }) {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    api.photoImage(id, controller.signal).then((blob) => {
      if (!controller.signal.aborted) setUrl((objectUrl = URL.createObjectURL(blob)));
    }, () => undefined);
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [id]);
  return url ? <img src={url} alt={label} width={132} height={132} /> : <span className="bp-photo-wait" aria-hidden="true" />;
}

/** The owner's own pictures. Scout marks the few it will show the image and video models. */
export default function BusinessPhotos() {
  const [state, setState] = useState<BusinessPhotoState>();
  const [working, setWorking] = useState("");
  const [error, setError] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    api.photos(controller.signal).then((next) => {
      if (!controller.signal.aborted) setState(next);
    }, (e: Error) => {
      if (!controller.signal.aborted) setError(e.message);
    });
    return () => controller.abort();
  }, []);

  async function run(status: string, work: () => Promise<void>) {
    setWorking(status);
    setError("");
    try {
      await work();
    } catch (e) {
      setError((e as Error).message);
      // some photos of a batch may have been saved before the failure
      await api.photos().then(setState, () => undefined);
    } finally {
      setWorking("");
    }
  }

  function upload(event: ChangeEvent<HTMLInputElement>) {
    if (!state) return;
    const files = [...(event.target.files ?? [])].slice(0, state.limit - state.photos.length);
    event.target.value = "";
    if (!files.length) return;
    void run("Adding photos…", async () => {
      // read them all first, so one unreadable file cannot leave a batch without its references chosen
      const photos = await Promise.all(files.map(photoData));
      for (const [i, data] of photos.entries()) {
        const last = i === photos.length - 1;
        setWorking(last ? "Choosing the best ones…" : `Adding photo ${i + 1} of ${photos.length}…`);
        setState(await api.addPhoto(data, !last));
      }
    });
  }

  if (!state) return error ? <p className="creative-error" role="alert">{error}</p> : null;
  const full = state.photos.length >= state.limit;
  const chosen = state.photos.filter((photo) => photo.reference).length;

  return (
    <section className="bp-photos" aria-labelledby="bp-photos-title">
      <h2 id="bp-photos-title">Business photos</h2>
      <p className="bp-photos-why">
        Add your products and shop. Scout picks the best 2 or 3, so the pictures and video in your reel look like your business.
        Only add photos you have the right to use.
      </p>
      {state.photos.length > 0 && (
        <ul className="bp-photo-grid">
          {state.photos.map((photo, i) => (
            <li key={photo.id} data-reference={photo.reference || undefined}>
              <Thumb id={photo.id} label={`Business photo ${i + 1}`} />
              {photo.reference && <span className="bp-photo-tag">Used in reels</span>}
              <button type="button" className="bp-photo-remove" aria-label={`Remove business photo ${i + 1}`} disabled={Boolean(working)}
                onClick={() => void run("Removing…", async () => setState(await api.removePhoto(photo.id)))}>×</button>
            </li>
          ))}
        </ul>
      )}
      <div className="bp-photo-actions">
        <label className="btn btn-quiet" aria-disabled={Boolean(working) || full}>
          Add photos
          <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={Boolean(working) || full} onChange={upload} />
        </label>
        {state.canImport && !full && (
          <button type="button" className="text-link" disabled={Boolean(working)}
            onClick={() => void run("Looking through your website…", async () => setState(await api.importPhotos()))}>
            Get them from your website
          </button>
        )}
        <span role="status">{working || (state.photos.length > 0 && chosen === 0 ? "None of these is clear enough to use yet." : "")}</span>
      </div>
      {error && <p className="creative-error" role="alert">{error}</p>}
    </section>
  );
}
