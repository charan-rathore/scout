import "../styles/live-map.css";

/** A Google Maps link (or a short maps.app link) can't be searched by text; anything else can. Pure, tested. */
export const searchableQuery = (q: string) => (/^https?:\/\//i.test(q.trim()) ? "" : q.trim());

/** Google's keyless embed for a text search, zoomed to street level. */
export const mapEmbedUrl = (q: string, zoom = 16) => `https://maps.google.com/maps?q=${encodeURIComponent(q)}&z=${zoom}&output=embed`;

/**
 * The real map, flowing in while Scout looks the shop up. Searching: the map opens on what the owner typed with a
 * sweep over it and the step Scout is on. Found: it re-centres on the exact listing, a pin card names the shop and the
 * nearby rivals Scout is comparing it with. The map is Google's own embed; Scout adds only the overlay.
 */
export function LiveMap({ query, found, step }: {
  /** What the owner typed or said. */
  query: string;
  /** The listing Scout matched, once it has. */
  found?: { title: string; address?: string; rivals?: string[]; mapsUrl?: string };
  /** What Scout is doing right now, while searching. */
  step?: string;
}) {
  const q = found ? [found.title, found.address].filter(Boolean).join(", ") : searchableQuery(query);
  if (!q) return null;
  return (
    <figure className={`live-map${found ? " is-found" : " is-searching"}`}>
      <div className="live-map-frame">
        <iframe key={q} title={found ? `Map of ${found.title}` : `Map search for ${q}`} src={mapEmbedUrl(q, found ? 17 : 15)}
          loading="eager" referrerPolicy="no-referrer-when-downgrade" />
        {!found && <div className="live-map-sweep" aria-hidden="true" />}
      </div>
      <figcaption className="live-map-card" aria-live="polite">
        {found ? (
          <>
            <b><span className="live-map-pin" aria-hidden="true" />{found.title}</b>
            {found.address && <span className="live-map-address">{found.address}</span>}
            {!!found.rivals?.length && (
              <span className="live-map-rivals">
                Comparing with {found.rivals.slice(0, 3).join(", ")}{found.rivals.length > 3 ? ` and ${found.rivals.length - 3} more` : ""}
              </span>
            )}
            {found.mapsUrl && <a href={found.mapsUrl} target="_blank" rel="noreferrer">Open in Google Maps</a>}
          </>
        ) : (
          <><span className="live-map-dot" aria-hidden="true" />{step ?? "Finding it on Google Maps"}…</>
        )}
      </figcaption>
    </figure>
  );
}
