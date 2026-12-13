import { useEffect, useRef } from "react";
import type * as Leaflet from "leaflet";
import { publicSource } from "../lib/workflow";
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
        attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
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
        const content = document.createElement("div");
        const title = document.createElement("b");
        title.textContent = p.title;
        content.append(title);
        if (bits) {
          const details = document.createElement("span");
          details.textContent = bits;
          content.append(document.createElement("br"), details);
        }
        const url = publicSource(p.mapsUrl);
        if (url) {
          const link = document.createElement("a");
          link.href = url;
          link.target = "_blank";
          link.rel = "noreferrer";
          link.textContent = "Open in Google Maps";
          content.append(document.createElement("br"), link);
        }
        return content;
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

/** Keep unresolved links and names out of the embed. The drawing represents activity, never a geographic match. */
export function LiveMap({ query, found, step }: {
  /** What the owner typed or said. */
  query: string;
  /** The listing Scout matched, once it has. */
  found?: MapFound;
  /** What Scout is doing right now, while searching. */
  step?: string;
}) {
  const q = found ? [found.title, found.address].filter(Boolean).join(", ") : searchableQuery(query);
  if (!found) return (
    <figure className="live-map is-searching">
      <div className="live-map-frame search-drawing">
        <svg viewBox="0 0 360 204" aria-hidden="true" fill="none" strokeLinecap="round">
          <path d="M-6 32Q70 65 164 35T370 36M-9 159Q120 128 211 160T370 165M89 -10L56 218M240 -5L286 215" stroke="var(--white)" strokeWidth="17"/>
          <path d="M30 148Q99 148 105 102T191 77T302 48" stroke="var(--rani-deep)" strokeWidth="3" strokeDasharray="4 8" className="search-route"/>
          {[[37,90],[139,149],[209,30],[312,106]].map(([x,y],i) => <g key={i} transform={`translate(${x} ${y})`} stroke="var(--ink)" strokeWidth="1.6">
            <rect x="-18" y="-10" width="36" height="25" rx="3" fill="var(--white)"/>
            <path d="M-21 -4L-16 -15H16L21 -4Z" fill={["var(--indigo)","var(--rani)","var(--forest)","var(--haldi)"][i]}/>
            <path d="M-4 15V3H4V15"/>
          </g>)}
          <g className="search-lens" stroke="var(--ink)" strokeWidth="5">
            <path d="M198 113l19 19"/><circle cx="181" cy="96" r="23" fill="var(--white)" fillOpacity=".8"/>
          </g>
        </svg>
      </div>
      <figcaption className="live-map-card"><span className="live-map-dot" aria-hidden="true" />{step ?? (q ? "Looking for a match" : "Checking your Maps link")}…</figcaption>
    </figure>
  );
  const mapsUrl = publicSource(found.mapsUrl);
  return (
    <figure className="live-map is-found">
      <div className="live-map-frame">
        {found.lat !== undefined && found.lng !== undefined ? <StreetMap found={found} /> :
          <iframe key={q} title={`Map of ${found.title}`} src={mapEmbedUrl(q, 17)}
            loading="eager" referrerPolicy="no-referrer-when-downgrade" />}
      </div>
      <figcaption className="live-map-card" aria-live="polite">
            <b><span className="live-map-pin" aria-hidden="true" />{found.title}</b>
            {found.address && <span className="live-map-address">{found.address}</span>}
            {!!found.rivals?.length && (
              <span className="live-map-rivals">
                Comparing with {found.rivals.slice(0, 3).join(", ")}{found.rivals.length > 3 ? ` and ${found.rivals.length - 3} more` : ""}
              </span>
            )}
            {mapsUrl && <a href={mapsUrl} target="_blank" rel="noreferrer">Open in Google Maps</a>}
      </figcaption>
    </figure>
  );
}
