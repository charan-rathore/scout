import { useState, type FormEvent } from "react";
import { ProfileEditInput, type BusinessProfile } from "@scout/contracts";
import { priceText, SOURCE_LABEL } from "./ProfileDetails";

export type ShopFieldKey = "offerings" | "tone" | "languages" | "address" | "summary" | "audience" | "competitors" | "category";

type FieldSpec = {
  key: ShopFieldKey;
  label: string;
  sourceKey: string;
  max: number;
  list?: boolean;
  multiline?: boolean;
};

const CORE_FIELDS: FieldSpec[] = [
  { key: "offerings", label: "Sells", sourceKey: "offerings", max: 80, list: true },
  { key: "tone", label: "Tone", sourceKey: "tone", max: 120 },
  { key: "languages", label: "Languages", sourceKey: "languages", max: 30, list: true },
  { key: "address", label: "Address", sourceKey: "location", max: 240 },
];

const EXTRA_FIELDS: FieldSpec[] = [
  { key: "summary", label: "About the business", sourceKey: "summary", max: 600, multiline: true },
  { key: "audience", label: "Audience", sourceKey: "audience", max: 240 },
  { key: "competitors", label: "Competitors", sourceKey: "competitors", max: 80, list: true },
  { key: "category", label: "Category", sourceKey: "category", max: 80 },
];

function rawValue(profile: BusinessProfile, key: ShopFieldKey): string {
  if (key === "address") return profile.location?.address ?? "";
  const value = profile[key];
  return Array.isArray(value) ? value.join("\n") : (value ?? "");
}

function displayValue(profile: BusinessProfile, key: ShopFieldKey): string {
  if (key === "address") return profile.location?.address ?? "";
  const value = profile[key];
  return Array.isArray(value) ? value.join(", ") : (value ?? "");
}

/** Builds a minimal edit payload containing only the single changed field, or undefined if nothing changed. */
export function singleFieldChange(key: ShopFieldKey, raw: string, profile: BusinessProfile): ProfileEditInput | undefined {
  if (key === "address") {
    const trimmed = raw.trim();
    if (trimmed === (profile.location?.address ?? "")) return undefined;
    const city = profile.location?.city;
    return { location: { ...(city ? { city } : {}), ...(trimmed ? { address: trimmed } : {}) } };
  }
  if (key === "offerings" || key === "languages" || key === "competitors") {
    const next = raw.split("\n").map((part) => part.trim()).filter(Boolean);
    if (JSON.stringify(next) === JSON.stringify(profile[key] ?? [])) return undefined;
    return { [key]: next };
  }
  const trimmed = raw.trim();
  if (trimmed === (profile[key] ?? "")) return undefined;
  return { [key]: trimmed };
}

function SourceTag({ profile, field }: { profile: BusinessProfile; field: string }) {
  const source = profile.fieldSources[field];
  if (!source) return null;
  return <small className={source === "manual" ? "creative-manual" : undefined}>{SOURCE_LABEL[source]}</small>;
}

function Chevron() {
  return (
    <svg className="shop-chev" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
      <path d="M6 3.5L10.5 8L6 12.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ShopDetails({ profile, busy, readOnly, onSaveField, onEditAll, onError }: {
  profile: BusinessProfile;
  busy: boolean;
  readOnly: boolean;
  /** False when the save failed, so the typed words stay in the box. */
  onSaveField: (edit: ProfileEditInput) => Promise<boolean>;
  onEditAll: () => void;
  onError: (message: string) => void;
}) {
  const [active, setActive] = useState<ShopFieldKey | null>(null);
  const price = priceText(profile.priceRange);

  const editableRows = [...CORE_FIELDS, ...EXTRA_FIELDS].filter((spec) => {
    if (spec.key === active) return true;
    return Boolean(displayValue(profile, spec.key));
  });

  async function handleSubmit(spec: FieldSpec, event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const raw = String(new FormData(event.currentTarget).get(spec.key) ?? "");
    const update = singleFieldChange(spec.key, raw, profile);
    if (!update) {
      setActive(null);
      onError("");
      return;
    }
    const parsed = ProfileEditInput.safeParse(update);
    if (!parsed.success) {
      onError(`Check ${spec.label.toLowerCase()}: ${parsed.error.issues[0]?.message}`);
      return;
    }
    if (await onSaveField(update)) setActive(null);
  }

  return (
    <section className="shop-details" aria-labelledby="profile-details">
      <h2 id="profile-details" className="sr-only">Business details</h2>
      <div className="shop-facts">
        {editableRows.map((spec) => {
          const isEditing = active === spec.key && !readOnly;
          const value = displayValue(profile, spec.key);
          return (
            <div className={isEditing ? "shop-fact is-editing" : "shop-fact"} key={spec.key}>
              <div className="shop-fact-top">
                <span className="shop-fact-label">
                  {spec.label} <SourceTag profile={profile} field={spec.sourceKey} />
                </span>
                {!readOnly && !isEditing && (
                  <button type="button" className="shop-fact-edit" disabled={busy} aria-label={`Edit ${spec.label}`}
                    onClick={() => { setActive(spec.key); onError(""); }}>
                    <span aria-hidden="true">Edit</span>
                    <Chevron />
                  </button>
                )}
              </div>
              {isEditing ? (
                <form className="shop-fact-form" onSubmit={(event) => void handleSubmit(spec, event)}>
                  <fieldset disabled={busy}>
                    <label className="creative-field">
                      <span className="sr-only">{spec.label}</span>
                      {spec.list || spec.multiline ? (
                        <textarea name={spec.key} rows={3} defaultValue={rawValue(profile, spec.key)}
                          maxLength={spec.list ? undefined : spec.max} autoFocus />
                      ) : (
                        <input name={spec.key} defaultValue={rawValue(profile, spec.key)} maxLength={spec.max}
                          required={spec.key === "category" && Boolean(profile.category)} autoFocus />
                      )}
                      {spec.list && <small>One per line</small>}
                    </label>
                    <div className="shop-fact-actions">
                      <button className="btn btn-primary">{busy ? "Saving…" : "Save"}</button>
                      <button type="button" className="text-link" onClick={() => { setActive(null); onError(""); }}>Cancel</button>
                    </div>
                  </fieldset>
                </form>
              ) : (
                <p className="shop-fact-value">{value}</p>
              )}
            </div>
          );
        })}
        {price && (
          <div className="shop-fact">
            <div className="shop-fact-top">
              <span className="shop-fact-label">Price range <SourceTag profile={profile} field="priceRange" /></span>
            </div>
            <p className="shop-fact-value">{price}</p>
          </div>
        )}
        {profile.rating && (
          <div className="shop-fact">
            <div className="shop-fact-top">
              <span className="shop-fact-label">Rating <SourceTag profile={profile} field="rating" /></span>
            </div>
            <p className="shop-fact-value">{profile.rating.value} / 5 · {profile.rating.count.toLocaleString("en-IN")} reviews</p>
          </div>
        )}
      </div>
      {!readOnly && (
        <div className="shop-details-foot">
          <button type="button" className="text-link" disabled={busy} onClick={onEditAll}>Edit all details</button>
        </div>
      )}
    </section>
  );
}
