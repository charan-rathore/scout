/** `/v1?__p=investigations/x&revision=2` → `/v1/investigations/x?revision=2`. Leaves an original URL alone. */
export function originalUrl(url: string): string {
  const u = new URL(url, "http://local");
  const p = u.searchParams.get("__p");
  if (p === null) return url;
  u.searchParams.delete("__p");
  const q = u.searchParams.toString();
  return `/v1/${p}${q ? `?${q}` : ""}`;
}
