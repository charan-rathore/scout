import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { api, type BusinessPhotoState, type PhotoSlot, type PhotoSource } from "../lib/api";
import { photoData } from "../lib/photo-data";

const SLOTS: Array<{ kind: PhotoSlot; label: string }> = [
  { kind: "shopfront", label: "Shopfront" },
  { kind: "product", label: "Your best-seller" },
  { kind: "inside", label: "Inside your shop" },
];
const FROM: Record<PhotoSource, string> = {
  shopfront: "Shopfront",
  product: "Best-seller",
  inside: "Inside",
  upload: "You added",
  website: "Website",
  maps: "Google Maps",
  search: "Google Images",
};
const FOUND: PhotoSource[] = ["website", "maps", "search"];
/** Enough for a first look; the rest are one tap away, so thirty photos do not bury the business details. */
const SHOWN = 8;
const TYPES = "image/jpeg,image/png,image/webp";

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

/**
 * Pictures of the business. Scout marks the few it will show the image and video models.
 * During setup it asks for three, and looks online by itself while the owner carries on.
 */
export default function BusinessPhotos({ setup, lookNow, profileId }: { setup: boolean; lookNow: boolean; profileId: string }) {
  const [state, setState] = useState<BusinessPhotoState>();
  const [working, setWorking] = useState("");
  const [finding, setFinding] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [error, setError] = useState("");
  const search = useRef(0);

  function find() {
    const mine = ++search.current;
    setFinding(true);
    setError("");
    api.importPhotos().then((next) => {
      if (search.current === mine) setState(next);
    }, async (e: Error) => {
      setError(e.message);
      await api.photos().then(setState, () => undefined);
    }).finally(() => {
      if (search.current === mine) setFinding(false);
    });
  }

  useEffect(() => {
    const controller = new AbortController();
    api.photos(controller.signal).then((next) => {
      if (controller.signal.aborted) return;
      setState(next);
      // Once per business in this tab, so a photo the owner removed is not fetched again on the next visit.
      const looked = `scout.photos.looked.${profileId}`;
      if (lookNow && next.canImport && !next.photos.some((photo) => FOUND.includes(photo.source)) && !sessionStorage.getItem(looked)) {
        sessionStorage.setItem(looked, "1");
        find();
      }
    }, (e: Error) => {
      if (!controller.signal.aborted) setError(e.message);
    });
    return () => controller.abort();
    // `find` only touches state setters, and the component is remounted for another business.
  }, [lookNow, profileId]);

  // Photos from each place are saved as they arrive, so show them without waiting for the slowest.
  useEffect(() => {
    if (!finding) return;
    let stopped = false;
    const timer = setInterval(() => {
      api.photos().then((next) => {
        if (!stopped) setState(next);
      }, () => undefined);
    }, 3000);
    return () => {
      stopped = true;
      clearInterval(timer);
    };
  }, [finding]);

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

  function upload(event: ChangeEvent<HTMLInputElement>, room: number, kind?: PhotoSlot) {
    const files = [...(event.target.files ?? [])].slice(0, room);
    event.target.value = "";
    if (!files.length) return;
    void run(files.length > 1 ? "Adding photos…" : "Adding your photo…", async () => {
      // read them all first, so one unreadable file cannot leave a batch without its references chosen
      const photos = await Promise.all(files.map(photoData));
      for (const [i, data] of photos.entries()) {
        const last = i === photos.length - 1;
        setWorking(last ? "Choosing the best ones…" : `Adding photo ${i + 1} of ${photos.length}…`);
        setState(await api.addPhoto(data, !last, kind));
      }
    });
  }

  if (!state) return error ? <p className="creative-error" role="alert">{error}</p> : null;

  const busy = Boolean(working);
  const own = state.photos.filter((photo) => !FOUND.includes(photo.source)).length;
  const full = own >= state.limit;
  const slots = setup ? SLOTS.map((slot) => ({ ...slot, photo: state.photos.find((photo) => photo.source === slot.kind) })) : [];
  const inSlot = new Set(slots.map((slot) => slot.photo?.id));
  const rest = state.photos.filter((photo) => !inSlot.has(photo.id)).sort((a, b) => Number(b.reference) - Number(a.reference));
  const visible = showAll ? rest : rest.slice(0, SHOWN);
  const noneUsable = state.photos.length > 0 && !state.photos.some((photo) => photo.reference);

  const remove = (id: string) => void run("Removing…", async () => setState(await api.removePhoto(id)));
  const card = (id: string, reference: boolean, label: string) => (
    <div className="bp-photo-tile" data-reference={reference || undefined}>
      <Thumb id={id} label={label} />
      {reference && <span className="bp-photo-tag">Used in reels</span>}
      <button type="button" className="bp-photo-remove" aria-label={`Remove ${label.toLowerCase()}`} disabled={busy} onClick={() => remove(id)}>×</button>
    </div>
  );

  return (
    <section className="bp-photos" aria-labelledby="bp-photos-title">
      <h2 id="bp-photos-title">{setup ? "Add photos of your shop (optional)" : "Business photos"}</h2>
      <p className="bp-photos-why">
        Scout uses the best 2 or 3, so the pictures and video in your reel look like your business.
        {state.canImport && " It also looks on your website, Google Maps and Google Images. Remove any that aren’t your shop."}
      </p>
      {setup && (
        <ul className="bp-photo-slots">
          {slots.map(({ kind, label, photo }) => (
            <li key={kind}>
              {photo ? card(photo.id, photo.reference, `${label} photo`) : (
                <label className="bp-photo-slot" aria-disabled={busy || full}>
                  <span aria-hidden="true">+</span>
                  <input className="sr-only" type="file" accept={TYPES} aria-label={`Add a photo: ${label}`} disabled={busy || full}
                    onChange={(event) => upload(event, 1, kind)} />
                </label>
              )}
              <span className="bp-photo-from">{label}</span>
            </li>
          ))}
        </ul>
      )}
      {rest.length > 0 && (
        <ul className="bp-photo-grid">
          {visible.map((photo, i) => (
            <li key={photo.id}>
              {card(photo.id, photo.reference, `Photo ${i + 1}, ${FROM[photo.source]}`)}
              <span className="bp-photo-from">{FROM[photo.source]}</span>
            </li>
          ))}
        </ul>
      )}
      {rest.length > SHOWN && (
        <button type="button" className="text-link bp-photo-more" aria-expanded={showAll} onClick={() => setShowAll(!showAll)}>
          {showAll ? "Show fewer" : `Show all ${rest.length} photos`}
        </button>
      )}
      <div className="bp-photo-actions">
        <label className={setup ? "text-link" : "btn btn-quiet"} aria-disabled={busy || full}>
          {setup ? "Add more photos" : "Add photos"}
          <input className="sr-only" type="file" accept={TYPES} multiple disabled={busy || full}
            onChange={(event) => upload(event, state.limit - own)} />
        </label>
        {state.canImport && !finding && (
          <button type="button" className="text-link" disabled={busy} onClick={find}>Find photos online</button>
        )}
        <span role="status">
          {working || (finding ? "Looking for your photos online. You can carry on while this runs." : noneUsable ? "None of these is clear enough to use yet." : "")}
        </span>
      </div>
      {error && <p className="creative-error" role="alert">{error}</p>}
    </section>
  );
}
