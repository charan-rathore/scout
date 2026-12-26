import { useEffect, useRef, useState, type ChangeEvent } from "react";
import { api, type BusinessPhotoState, type PhotoSlot, type PhotoSource } from "../lib/api";
import { MEDIA_ACCEPT, photoData } from "../lib/photo-data";
import type { PhotoFacts } from "../lib/guide";
import { writeQueue } from "../lib/write-queue";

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
/** The image and video models take at most this many reference photos. */
const PICKS = 3;
const TYPES = MEDIA_ACCEPT;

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
export default function BusinessPhotos({ setup, flow, shop, lookNow, profileId, onFacts }: {
  setup: boolean; lookNow: boolean; profileId: string;
  /** Inside the setup steps: the step's title is the page's, and the best-seller leads. */
  flow?: boolean;
  /** Inside the Shop page: the three slots lead cleanly without setup prose. */
  shop?: boolean;
  /** How many photos came from where, for the voice guide. */
  onFacts?: (facts: PhotoFacts) => void;
}) {
  const [state, setState] = useState<BusinessPhotoState>();
  const [working, setWorking] = useState("");
  const [finding, setFinding] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const search = useRef(0);
  const saving = useRef(0);
  /** The owner's picks not yet saved. They win over anything loaded meanwhile, such as during an online search. */
  const [wanted, setWanted] = useState<string[]>();
  const [writes] = useState(writeQueue);
  const gone = useRef(new Set<string>());
  const order = useRef({ photos: "", picks: "", ids: [] as string[] });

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

  const count = (source: PhotoSource) => state?.photos.filter((photo) => photo.source === source).length ?? 0;
  const facts = state && { website: count("website"), maps: count("maps"), search: count("search"), picked: state.photos.filter((photo) => photo.reference).length, looking: finding };
  const factsKey = facts && JSON.stringify(facts);
  useEffect(() => { if (facts) onFacts?.(facts); }, [factsKey, onFacts]);

  if (!state) return error ? <p className="creative-error" role="alert">{error}</p> : null;

  const busy = Boolean(working);
  const all = wanted ? state.photos.map((photo) => ({ ...photo, reference: wanted.includes(photo.id) })) : state.photos;
  const own = state.photos.filter((photo) => !FOUND.includes(photo.source)).length;
  const full = own >= state.limit;
  const ordered = flow || shop ? [SLOTS[1]!, SLOTS[0]!, SLOTS[2]!] : SLOTS;
  const showSlots = setup || Boolean(shop);
  const slots = showSlots ? ordered.map((slot) => {
    const direct = all.find((photo) => photo.source === slot.kind);
    const lead = shop && slot.kind === "product" && !direct
      ? all.find((photo) => photo.reference && photo.source !== "shopfront" && photo.source !== "inside")
      : undefined;
    return { ...slot, photo: direct ?? lead };
  }) : [];
  const inSlot = new Set(slots.map((slot) => slot.photo?.id));
  const unslotted = all.filter((photo) => !inSlot.has(photo.id));
  const picked = all.filter((photo) => photo.reference).map((photo) => photo.id);
  // Picked ones go first when photos arrive or leave, and when Scout picks. Never when the owner taps: a tile
  // must not jump away from under their finger.
  const photos = unslotted.map((photo) => photo.id).sort().join();
  const picks = [...picked].sort().join();
  if (order.current.photos !== photos || (!saving.current && order.current.picks !== picks)) {
    order.current = { photos, picks, ids: [...unslotted].sort((a, b) => Number(b.reference) - Number(a.reference)).map((photo) => photo.id) };
  }
  const rest = order.current.ids.flatMap((id) => unslotted.filter((photo) => photo.id === id));
  // a picked photo is never folded away
  const visible = showAll ? rest : rest.filter((photo, i) => i < SHOWN || photo.reference);

  function toggle(id: string) {
    if (!picked.includes(id) && picked.length >= PICKS) {
      setNote(`Your reel can use ${PICKS} photos. Tap a picked one to drop it first.`);
      return;
    }
    const ids = picked.includes(id) ? picked.filter((other) => other !== id) : [...picked, id];
    const mine = ++saving.current;
    setNote("");
    setError("");
    setWanted(ids);
    const settle = (next?: BusinessPhotoState) => {
      if (saving.current !== mine) return;
      if (next) setState(next);
      setWanted(undefined);
    };
    // The server refuses a list that names a removed photo, so those are left out when it is sent.
    writes.latest(() => api.choosePhotos(ids.filter((other) => !gone.current.has(other)))).then((next) => {
      if (next) settle(next);
    }, async (e: Error) => {
      setError(e.message);
      settle(await api.photos().catch(() => undefined));
    });
  }

  const remove = (id: string) => void run("Removing…", () => writes.inTurn(async () => {
    setState(await api.removePhoto(id));
    gone.current.add(id);
  }));
  const card = (id: string, reference: boolean, label: string) => (
    <div className="bp-photo-tile" data-reference={reference || undefined}>
      <button type="button" className="bp-photo-pick" aria-pressed={reference} aria-label={`Use in your reel: ${label}`} onClick={() => toggle(id)}>
        <Thumb id={id} label={label} />
      </button>
      <span className="bp-photo-check" aria-hidden="true">✓</span>
      {reference && <span className="bp-photo-tag">In your reel</span>}
      <button type="button" className="bp-photo-remove" aria-label={`Remove ${label.toLowerCase()}`} disabled={busy} onClick={() => remove(id)}>×</button>
    </div>
  );

  return (
    <section className={shop ? "bp-photos bp-photos-shop" : "bp-photos"} aria-label={flow || shop ? "Photos for your reel" : undefined} aria-labelledby={flow || shop ? undefined : "bp-photos-title"}>
      {!flow && !shop && <h2 id="bp-photos-title">{setup ? "Pick the photos for your reel" : "Business photos"}</h2>}
      {!shop && (
        <p className="bp-photos-why">
          {flow ? `Pick up to ${PICKS} photos. Your reel will look like these.` : `Tap up to ${PICKS}. The pictures and video in your reel will look like these.`}
          {state.canImport && " Scout also looks on your website, Google Maps and Google Images; remove any that aren’t your shop."}
        </p>
      )}
      {!shop && state.photos.length > 0 && (
        <p className="bp-photo-count" role="status"><b>{picked.length}</b> of {PICKS} picked</p>
      )}
      {showSlots && (
        <ul className="bp-photo-slots">
          {slots.map(({ kind, label, photo }) => (
            <li key={kind}>
              {photo ? card(photo.id, photo.reference, `${label} photo`) : (
                <label className="bp-photo-slot" aria-disabled={busy || full}>
                  <span aria-hidden="true">+</span>
                  {(flow || shop) && <b>{shop ? (kind === "product" ? "Best-seller" : kind === "inside" ? "Inside" : "Shopfront") : kind === "product" ? "Add your best seller" : label}</b>}
                  <input className="sr-only" type="file" accept={TYPES} aria-label={`Add a photo: ${label}`} disabled={busy || full}
                    onChange={(event) => upload(event, 1, kind)} />
                </label>
              )}
              {!shop && <span className="bp-photo-from">{label}</span>}
            </li>
          ))}
        </ul>
      )}
      {shop && state.photos.length > 0 && (
        <p className="bp-photo-count" role="status"><b>{picked.length}</b> of {PICKS} picked for reels</p>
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
        <label className={setup || shop ? "text-link" : "btn btn-quiet"} aria-disabled={busy || full} data-guide="add_photos">
          {setup || shop ? "Add more photos" : "Add photos"}
          <input className="sr-only" type="file" accept={TYPES} multiple disabled={busy || full}
            onChange={(event) => upload(event, state.limit - own)} />
        </label>
        {state.canImport && !finding && (
          <button type="button" className="text-link" disabled={busy} onClick={find}>Find photos online</button>
        )}
        <span role="status">
          {working || note || (finding ? "Looking for your photos online. You can carry on while this runs." : "")}
        </span>
      </div>
      {error && <p className="creative-error" role="alert">{error}</p>}
    </section>
  );
}
