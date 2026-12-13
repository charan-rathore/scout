import { useEffect, useRef } from "react";
import type * as Leaflet from "leaflet";
import { offsetMetres, shortCount } from "./street-viz";
import "../styles/live-map.css";

/** A Google Maps link (or a short maps.app link) can't be searched by text; anything else can. Pure, tested. */
export const searchableQuery = (q: string) => (/^https?:\/\//i.test(q.trim()) ? "" : q.trim());

/** Google's keyless embed for a text search, zoomed to street level. */
export const mapEmbedUrl = (q: string, zoom = 16) => `https://maps.google.com/maps?q=${encodeURIComponent(q)}&z=${zoom}&output=embed`;

export interface MapPlace {
  title: string;
  address?: string;
  lat?: number;
  lng?: number;
  rating?: { value: number; count: number };
  runsMetaAds?: boolean;
  mapsUrl?: string;
}

export interface MapFound extends MapPlace {
  rivals?: string[];
  places?: MapPlace[];
}

const fmtDist = (d: number) => (d >= 1000 ? `${(d / 1000).toFixed(1)} km` : `${d} m`);

/** Real map tiles (OpenStreetMap, no key) with a numbered pin per shop the report found. */
function StreetMap({ found }: { found: MapFound }) {
  const el = useRef<HTMLDivElement>(null);
  // Rivals stream in after the shop is found; a stable key re-creates the map when the plotted set changes.
  const placesKey = (found.places ?? []).map((p) => `${p.title}:${p.lat},${p.lng}`).join("|");

  useEffect(() => {
    if (!el.current || found.lat === undefined || found.lng === undefined) return;
    let map: Leaflet.Map | undefined;
    let cancelled = false;
    const here = { lat: found.lat, lng: found.lng };
    const rivals = (found.places ?? [])
      .filter((p) => p.lat !== undefined && p.lng !== undefined)
      .map((p) => {
        const { dx, dy } = offsetMetres(here, { lat: p.lat!, lng: p.lng! });
        return { place: p, dist: Math.round(Math.hypot(dx, dy)) };
      })
      .sort((a, b) => a.dist - b.dist);

    // Leaflet only loads when a report actually has coordinates; it needs window, so it stays out of tests and the bundle.
    void Promise.all([import("leaflet"), import("leaflet/dist/leaflet.css")]).then(([L]) => {
      if (cancelled || !el.current) return;
      map = L.map(el.current, { scrollWheelZoom: false }).setView([here.lat, here.lng], 16);
      L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19,
        attribution: "© OpenStreetMap contributors",
      }).addTo(map);

      const pin = (n: number | null, cls: string) =>
        L.divIcon({
          className: `lm-pin ${cls}`,
          html: n === null ? '<i class="lm-pin-self" aria-hidden="true"></i>' : `<span class="lm-pin-num num">${n}</span>`,
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        });
      const popup = (p: MapPlace, dist?: number) => {
        const bits = [
          p.rating ? `★ ${p.rating.value.toFixed(1)} (${shortCount(p.rating.count)})` : null,
          dist !== undefined ? fmtDist(dist) : null,
          p.runsMetaAds ? "Runs Meta ads" : null,
        ].filter(Boolean).join(" · ");
        return `<b>${p.title}</b>${bits ? `<br><span>${bits}</span>` : ""}${p.mapsUrl ? `<br><a href="${p.mapsUrl}" target="_blank" rel="noreferrer">Open in Google Maps</a>` : ""}`;
      };

      rivals.forEach(({ place, dist }, i) => {
        L.marker([place.lat!, place.lng!], { icon: pin(i + 1, `is-rival${place.runsMetaAds ? " is-ads" : ""}`) })
          .addTo(map!)
          .bindPopup(popup(place, dist));
      });
      L.marker([here.lat, here.lng], { icon: pin(null, "is-self"), zIndexOffset: 500 })
        .addTo(map!)
        .bindPopup(popup(found));

      if (rivals.length) {
        const bounds = L.latLngBounds([[here.lat, here.lng], ...rivals.map(({ place }) => [place.lat!, place.lng!] as [number, number])]);
        map!.fitBounds(bounds.pad(0.12));
      }
      setTimeout(() => map?.invalidateSize(), 60);
    });

    return () => {
      cancelled = true;
      map?.remove();
    };
    // placesKey stands in for found.places; the rest of `found` is read once per shop.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [found.lat, found.lng, found.title, placesKey]);

  return <div ref={el} className="live-map-leaflet" role="region" aria-label={`Map of ${found.title} and nearby shops`} />;
}

/**
 * The real map, flowing in while Scout looks the shop up. Searching: Google's embed opens on what the owner typed
 * with a sweep over it. Found: real map tiles with a pin per shop when coordinates exist, else the Google embed.
 */
export function LiveMap({
  query,
  found,
  step,
}: {
  /** What the owner typed or said. */
  query: string;
  /** The listing Scout matched, once it has. */
  found?: MapFound;
  /** What Scout is doing right now, while searching. */
  step?: string;
}) {
  const embedQuery = found
    ? [found.title, found.address].filter(Boolean).join(", ")
    : searchableQuery(query);

  if (!found && !embedQuery) return null;

  const hasCoords = found?.lat !== undefined && found?.lng !== undefined;

  if (!found) {
    return (
      <figure className="live-map is-searching">
        <div className="live-map-frame">
          <iframe
            key={embedQuery}
            title={`Map search for ${embedQuery}`}
            src={mapEmbedUrl(embedQuery, 15)}
            loading="eager"
            referrerPolicy="no-referrer-when-downgrade"
          />
          <div className="live-map-sweep" aria-hidden="true" />
        </div>
        <figcaption className="live-map-card" aria-live="polite">
          <span className="live-map-dot" aria-hidden="true" />
          {step ?? "Finding it on Google Maps"}…
        </figcaption>
      </figure>
    );
  }

  return (
    <figure className="live-map is-found">
      <div className="live-map-frame">
        {hasCoords ? (
          <StreetMap found={found} />
        ) : (
          <iframe
            key={embedQuery}
            title={`Map of ${found.title}`}
            src={mapEmbedUrl(embedQuery, 17)}
            loading="eager"
            referrerPolicy="no-referrer-when-downgrade"
          />
        )}
      </div>
      <figcaption className="live-map-card" aria-live="polite">
        <b>
          <span className="live-map-pin" aria-hidden="true" />
          {found.title}
        </b>
        {found.address && <span className="live-map-address">{found.address}</span>}
        {!!found.rivals?.length && (
          <span className="live-map-rivals">
            Comparing with {found.rivals.slice(0, 3).join(", ")}
            {found.rivals.length > 3 ? ` and ${found.rivals.length - 3} more` : ""}
          </span>
        )}
        {found.mapsUrl && (
          <a href={found.mapsUrl} target="_blank" rel="noreferrer">
            Open in Google Maps
          </a>
        )}
      </figcaption>
    </figure>
  );
}
