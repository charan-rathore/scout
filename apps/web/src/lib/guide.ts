/**
 * The voice guide on the setup screens (VOICE-ONB), without browser APIs: what its tools may do with what the model sends,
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

/** True when "Let Scout read it" would be accepted, so Scout may press it for them. */
export function readyToRead(v: FormValues): boolean {
  if (v.agency !== undefined && !v.agency.trim()) return false;
  const [site, maps] = [v.website.trim(), v.maps.trim()];
  if (maps && !isMapsLink(maps)) return false;
  if (site && !looksLikeSite(site) && !isMapsLink(site)) return false;
  return Boolean(site || maps);
}

const READING = { website: "their website", maps: "their Google Maps listing", both: "their website and Google Maps listing" } as const;

/** Said while the business is being created. */
export const readingNote = (from: keyof typeof READING) =>
  `The button is pressed. You are now reading ${READING[from]} to set up their business, and it takes a little while. Tell them that in one or two short sentences and ask them to stay on this page. Call no tool.`;

/** An Indian mobile number as the call needs it (+91 and ten digits), from however it was typed or said. */
export function indianMobile(value: unknown): string | undefined {
  if (typeof value !== "string" || /[^\d\s+()-]/.test(value.trim())) return undefined;
  const digits = value.replace(/\D/g, "").replace(/^(?:91|0)(?=\d{10}$)/, "");
  return /^[6-9]\d{9}$/.test(digits) ? `+91${digits}` : undefined;
}

export type SetupStep = "photos" | "call" | "details";
export interface PhotoFacts { website: number; maps: number; search: number; picked: number; looking: boolean }
export interface CallFacts { available: boolean; sample: boolean; done: boolean }

/**
 * What a setup step shows, for the model. Numbers and our own words only: no names, review text or listing text, because
 * those come from providers and this goes to a model that can call tools (AGENTS.md).
 */
export interface StepFacts {
  photos?: PhotoFacts;
  call?: CallFacts;
  /** A map with a pin is on the details step. */
  map: boolean;
  rating?: { value: number; count: number };
  /** The cards about the shops around them, when they were read. */
  street?: { reviewsRead: number; nearby: number; middle?: number };
}

const times = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/** Undefined while the step is still loading. */
export function stepNote(step: SetupStep, f: StepFacts): string | undefined {
  const street = f.street;
  if (step === "photos") {
    const p = f.photos;
    if (!p) return undefined;
    const from = [["their website", p.website], ["their Google Maps listing", p.maps], ["Google Images", p.search]] as const;
    const found = from.filter(([, n]) => n > 0).map(([place, n]) => `${place} (${n})`);
    return [
      "Step on screen: Photos.",
      found.length ? `You took these photos from ${found.join(", ")}. Picked for the reel: ${p.picked} of 3.`
        : p.looking ? "You are still looking for their photos online."
          : "No photos were found online, so they should add their own.",
      found.length && p.looking ? "You are still looking for more." : "",
      "'Add more photos' and 'Next' are on screen.",
    ].filter(Boolean).join(" ");
  }
  if (step === "call") {
    const c = f.call;
    if (!c) return undefined;
    return [
      "Step on screen: Quick call.",
      c.done ? "The call with them is already done and its notes were added; they can go on to check their details."
        : !c.available ? "The call isn't available right now; they can go on to check their details."
          : c.sample ? "This is a sample copy: the consent box, mobile number box and 'Call my phone' button run a sample interview, and no phone is called."
            : "A consent box to tick, a mobile number box and the 'Call my phone' button are on screen.",
      street?.reviewsRead ? `Below are cards from ${times(street.reviewsRead, "review")}: what customers love and complain about${street.nearby ? ", and review counts beside nearby shops" : ""}.` : "",
    ].filter(Boolean).join(" ");
  }
  return [
    "Step on screen: Your details: a table of what you found, with 'Edit' beside each detail and the yes button under them.",
    f.call?.done ? "Their phone call is done and its answers are in the table." : "",
    f.map ? "A map above the table has a pin on the address you found." : "",
    f.rating ? `Their Google rating is ${f.rating.value.toFixed(1)} stars from ${times(f.rating.count, "review")}.` : "",
    street?.nearby ? `Cards below show ${times(street.nearby, "similar shop")} around them${street.middle === undefined ? "" : `, whose middle rating is ${street.middle.toFixed(1)}`}.` : "",
  ].filter(Boolean).join(" ");
}

/** Changes when a step has something new to say: it arrived, its photos came in, or the shops around it were read. */
export function stepKey(step: SetupStep, f: StepFacts): string {
  const p = f.photos;
  const c = f.call;
  if (step === "photos") return `photos:${p?.looking ? "looking" : "looked"}:${p && p.website + p.maps + p.search ? "found" : "none"}`;
  if (step === "call") return `call:${c?.done ? "done" : c?.available ? "open" : "shut"}:${f.street ? "street" : ""}`;
  return `details:${f.street ? "street" : ""}`;
}

/** What the bubble shows during the call: Scout's words, or the owner's own while Scout is thinking about them. */
export function guideCaption(view: CallView, lang: GuideLang): string {
  if (view.phase === "connecting") return lang === "hi-IN" ? "एक second…" : "One second…";
  if (view.phase === "thinking" && view.heard) return `“${view.heard}”`;
  return view.said || (lang === "hi-IN" ? "बोलिए, मैं सुन रही हूँ।" : "Go ahead, I’m listening.");
}
