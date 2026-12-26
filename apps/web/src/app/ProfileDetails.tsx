import type { BusinessProfile, ProfileSourceKind } from "@scout/contracts";

/* The business details, to read or to edit. Setup and the profile page show the same ones. */

export const SOURCE_LABEL: Record<ProfileSourceKind, string> = {
  maps: "Google Maps", website: "Website", interview: "Interview", manual: "Manual edit",
};
export const PROFILE_FIELDS: Array<{
  key: "name" | "category" | "summary" | "offerings" | "audience" | "tone" | "languages" | "competitors";
  label: string;
  max: number;
  list?: boolean;
}> = [
  { key: "name", label: "Business name", max: 120 },
  { key: "category", label: "Category", max: 80 },
  { key: "summary", label: "About the business", max: 600 },
  { key: "offerings", label: "Offerings", max: 80, list: true },
  { key: "tone", label: "Tone of voice", max: 120 },
  { key: "languages", label: "Languages", max: 30, list: true },
  { key: "audience", label: "Audience", max: 240 },
  { key: "competitors", label: "Competitors", max: 80, list: true },
];

/** A zero is a missing price, not a free one. */
export function priceText(range: { min?: number; max?: number } | undefined) {
  const rupees = (n: number) => `₹${n.toLocaleString("en-IN")}`;
  const min = range?.min || undefined;
  const max = range?.max || undefined;
  if (min && max) return `${rupees(min)} to ${rupees(max)}`;
  return min ? `from ${rupees(min)}` : max ? `up to ${rupees(max)}` : "";
}

function Source({ profile, field }: { profile: BusinessProfile; field: string }) {
  const source = profile.fieldSources[field];
  return source ? <small className={source === "manual" ? "creative-manual" : undefined}>{SOURCE_LABEL[source]}</small> : null;
}

export function ProfileFacts({ profile }: { profile: BusinessProfile }) {
  const price = priceText(profile.priceRange);
  return (
    <dl className="creative-fields">
      {PROFILE_FIELDS.map(({ key, label }) => {
        const field = profile[key];
        const value = Array.isArray(field) ? field.join(", ") : field;
        return value ? <div key={key}><dt>{label}</dt><dd>{value} <Source profile={profile} field={key} /></dd></div> : null;
      })}
      {price && <div><dt>Price range</dt><dd>{price} <Source profile={profile} field="priceRange" /></dd></div>}
      {profile.location?.address && <div><dt>Address</dt><dd>{profile.location.address} <Source profile={profile} field="location" /></dd></div>}
      {profile.rating && <div><dt>Rating</dt><dd>{profile.rating.value} / 5 · {profile.rating.count.toLocaleString("en-IN")} reviews <Source profile={profile} field="rating" /></dd></div>}
    </dl>
  );
}

/** The inputs for a form; `profileChanges` reads them back. */
export function ProfileInputs({ profile }: { profile: BusinessProfile }) {
  return PROFILE_FIELDS.map(({ key, label, list, max }) => {
    const value = profile[key];
    return (
      <label className="creative-field" key={key}>
        <span>{label} <Source profile={profile} field={key} /></span>
        {list || key === "summary" ?
          <textarea name={key} rows={3} defaultValue={Array.isArray(value) ? value.join("\n") : value} maxLength={list ? undefined : max} /> :
          <input name={key} defaultValue={String(value ?? "")} maxLength={max} required={key === "name" || (key === "category" && Boolean(value))} />}
        {list && <small>One per line</small>}
      </label>
    );
  });
}

/** Only what the owner actually changed, so untouched fields keep their source labels. */
export function profileChanges(form: FormData, profile: BusinessProfile) {
  return Object.fromEntries(PROFILE_FIELDS.flatMap(({ key, list }) => {
    const entered = form.get(key);
    if (typeof entered !== "string") return [];
    const value = list ? entered.split("\n").map((part) => part.trim()).filter(Boolean) : entered.trim();
    return JSON.stringify(value) === JSON.stringify(profile[key] ?? "") ? [] : [[key, value]];
  }));
}
