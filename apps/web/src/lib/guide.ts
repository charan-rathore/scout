/**
 * The voice guide on the two setup screens (VOICE-ONB), without browser APIs: what its tools may do with what the model sends,
 * and what the model is told about the screen.
 */
import type { AccountType } from "./accounts";
import { isMapsLink } from "./onboarding-intent";
import type { CallView } from "./realtime-call";
import { looksLikeSite } from "./site-link";

export type GuideLang = "hi-IN" | "en-IN";
export type GuideBox = "agency" | "name" | "website" | "maps" | "start";
export type TextBox = "agency" | "name" | "website";

const ROLES: Record<string, AccountType> = { business: "business", brand: "freelancer", agency: "agency" };
export const guideRole = (value: unknown): AccountType | null => (typeof value === "string" ? ROLES[value] ?? null : null);

const BOXES: readonly string[] = ["agency", "name", "website", "maps", "start"];
export const guideBox = (value: unknown): GuideBox | null => (typeof value === "string" && BOXES.includes(value) ? (value as GuideBox) : null);

/** What may be typed into a box for the owner. Null means type nothing and ask them to. Maps links are never dictated. */
export function boxText(box: unknown, text: unknown): { box: TextBox; text: string } | null {
  if (box !== "agency" && box !== "name" && box !== "website") return null;
  if (typeof text !== "string") return null;
  const value = text.trim().replace(/[।]+$/, "").trim();
  if (!value || value.length > 100) return null;
  if (box === "website") {
    const site = value.toLowerCase();
    return looksLikeSite(site) && !isMapsLink(site) ? { box, text: site } : null;
  }
  return { box, text: value };
}

export interface FormValues {
  /** Undefined when this form has no agency name box. */
  agency?: string;
  name: string;
  website: string;
  maps: string;
}

/** The box to light up after one is filled: the next one still empty, else the button. */
export function nextBox(v: FormValues): GuideBox {
  if (v.agency !== undefined && !v.agency.trim()) return "agency";
  if (!v.name.trim()) return "name";
  return v.website.trim() || v.maps.trim() ? "start" : "website";
}

const link = (value: string, wanted: "website" | "maps") => {
  const v = value.trim();
  if (!v) return "empty";
  if (isMapsLink(v)) return "has a Google Maps link";
  if (wanted === "website" && looksLikeSite(v)) return "has a website link";
  return wanted === "maps" ? "has something that is not a Google Maps link" : "has text that is not a link";
};

/** The form as the model is told it. Links are described, not quoted: Scout never reads them out. */
export function formState(v: FormValues): string {
  const name = (value: string) => (value.trim() ? `"${value.trim().slice(0, 100)}"` : "empty");
  return [
    v.agency === undefined ? "" : `Agency name box: ${name(v.agency)}.`,
    `Name box: ${name(v.name)}.`,
    `Website box: ${link(v.website, "website")}.`,
    `Google Maps link box: ${link(v.maps, "maps")}.`,
  ].filter(Boolean).join(" ");
}

/**
 * What Scout is told when a call on the setup form opens. `step` is the box it had reached on this form before a redial
 * (a trip to Google Maps, a change of language, a quiet spell), so it doesn't go back to what the owner already answered.
 */
export function setupOpening(why: "arrive" | "back", state: string, step: GuideBox | null): string {
  const first = why === "back" ? "They left the page for a moment and are back." : step ? "You are talking with them again on the form." : "They just arrived on the form.";
  if (!step) return `${first} ${state} ${why === "back" ? "Welcome them back in a few words and carry on with the next empty box." : "Say one short line about what you'll do together, then ask about the first empty box."}`;
  const where = step === "maps"
    ? "You were on the Google Maps link: they have already answered about the website, so do not ask about it again. Help them paste the Maps link."
    : step === "start"
      ? "You had reached the \"Let Scout read it\" button."
      : `You were on the ${step} box. Do not go back to boxes before it, even empty ones: they have already answered about those.`;
  return `${first} ${state} ${where} If that is now filled, go to the next step. Carry on in a few words, without greeting them again.`;
}

/** What the bubble shows during the call: Scout's words, or the owner's own while Scout is thinking about them. */
export function guideCaption(view: CallView, lang: GuideLang): string {
  if (view.phase === "connecting") return lang === "hi-IN" ? "एक second…" : "One second…";
  if (view.phase === "thinking" && view.heard) return `“${view.heard}”`;
  return view.said || (lang === "hi-IN" ? "बोलिए, मैं सुन रही हूँ।" : "Go ahead, I’m listening.");
}
