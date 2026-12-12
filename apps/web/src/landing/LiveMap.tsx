import "../styles/live-map.css";

/** A Google Maps link (or a short maps.app link) can't be searched by text; anything else can. Pure, tested. */
export const searchableQuery = (q: string) => (/^https?:\/\//i.test(q.trim()) ? "" : q.trim());

/** Google's keyless embed for a text search, zoomed to street level. */
export const mapEmbedUrl = (q: string, zoom = 16) => `https://maps.google.com/maps?q=${encodeURIComponent(q)}&z=${zoom}&output=embed`;

/** Keep unresolved links and names out of the embed. The drawing represents activity, never a geographic match. */
export function LiveMap({ query, found, step }: {
  /** What the owner typed or said. */
  query: string;
  /** The listing Scout matched, once it has. */
  found?: { title: string; address?: string; rivals?: string[]; mapsUrl?: string };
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
  return (
    <figure className="live-map is-found">
      <div className="live-map-frame">
        <iframe key={q} title={`Map of ${found.title}`} src={mapEmbedUrl(q, 17)}
          loading="eager" referrerPolicy="no-referrer-when-downgrade" />
      </div>
      <figcaption className="live-map-card" aria-live="polite">
            <b><span className="live-map-pin" aria-hidden="true" />{found.title}</b>
            {found.address && <span className="live-map-address">{found.address}</span>}
            {!!found.rivals?.length && (
              <span className="live-map-rivals">
                Comparing with {found.rivals.slice(0, 3).join(", ")}{found.rivals.length > 3 ? ` and ${found.rivals.length - 3} more` : ""}
              </span>
            )}
            {found.mapsUrl && <a href={found.mapsUrl} target="_blank" rel="noreferrer">Open in Google Maps</a>}
      </figcaption>
    </figure>
  );
}
