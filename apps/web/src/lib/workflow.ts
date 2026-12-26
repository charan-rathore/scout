import type { InvestigationView } from "@scout/contracts";
import { project, type Health } from "./api";

/** How the owner is told what kind of data is on screen. */
export function modeLabel(health: Pick<Health, "mode" | "provider">) {
  if (health.mode === "live") return "Live research";
  return `Replay${health.provider.includes("synthetic") ? ": sample data" : health.provider.includes("captured") ? ": recorded live data" : ""}`;
}

// The server cap also applies to every run.
export const RESEARCH_CALL_BUDGET = 4;

export interface ResearchLocation {
  id: string;
  revision?: number;
}

export function readResearchLocation(params = new URLSearchParams(location.search)): ResearchLocation | undefined {
  const id = params.get("investigation");
  const revision = Number(params.get("revision"));
  if (id && id.length <= 80) return { id, revision: Number.isSafeInteger(revision) && revision > 0 ? revision : undefined };
}

const LAST_RESEARCH = "scout:last-research";

/**
 * Keep the research the owner last had open for this tab, so the Storyboard step stays reachable from Business calls and the profile.
 * It is kept with the workspace it was opened in: an investigation belongs to one project, so after the workspace is switched the
 * old one would only lead to "not found".
 */
export function rememberResearch(research: ResearchLocation | undefined) {
  if (!research) return;
  try {
    sessionStorage.setItem(LAST_RESEARCH, JSON.stringify({ ...research, project: project() }));
  } catch {
    /* private mode: the step just stays locked until they open research again */
  }
}

/** The research last opened in this tab, if it was opened in the workspace that is selected now. */
export function lastResearch(): ResearchLocation | undefined {
  try {
    const raw = JSON.parse(sessionStorage.getItem(LAST_RESEARCH) ?? "null") as (Partial<ResearchLocation> & { project?: string }) | null;
    if (raw && raw.project === project() && typeof raw.id === "string" && raw.id.length > 0 && raw.id.length <= 80) {
      return { id: raw.id, revision: Number.isSafeInteger(raw.revision) && raw.revision! > 0 ? raw.revision : undefined };
    }
  } catch {
    /* unreadable: treat as none */
  }
}

export function workflowHref(path: "/app" | "/app/profile" | "/app/storyboard", research?: ResearchLocation) {
  if (!research) return path;
  const query = new URLSearchParams({ investigation: research.id });
  if (research.revision) query.set("revision", String(research.revision));
  return `${path}?${query}`;
}

/** The talk screen. Asked for by name, so the demo does not open its latest research over it. */
export const TALK_HREF = "/app?talk=1";

export function weeklyMoveStoryboardHref({ investigation, revision }: InvestigationView) {
  if (!revision.move || revision.move.promote.basis === "ask_owner") return;
  return `${workflowHref("/app/storyboard", { id: investigation.id, revision: revision.number })}&fromMove=1`;
}

const REEL_REQUEST = "scout.make-reel";
/** The owner asked for a reel by voice, so the storyboard page writes it and makes its pictures without more taps. */
export function askForReel(investigationId: string) {
  try { sessionStorage.setItem(REEL_REQUEST, investigationId); } catch { /* they can still tap "Write the script" */ }
}
export function reelAskedFor(investigationId: string | undefined) {
  try { return !!investigationId && sessionStorage.getItem(REEL_REQUEST) === investigationId; } catch { return false; }
}
export function reelRequestTaken() {
  try { sessionStorage.removeItem(REEL_REQUEST); } catch { /* nothing to clear */ }
}

export function businessSetupHref() {
  const params = new URLSearchParams(location.search);
  const path = location.pathname.replace(/\/$/, "");
  if (path === "/app/storyboard") params.set("next", "storyboard");
  // someone sent to onboarding from business search should come back to it, not land on the research page
  if (path === "/app/outreach") params.set("next", "outreach");
  params.delete("signin");
  params.delete("sourceError");
  const query = params.toString();
  return query ? `/app/onboarding?${query}` : "/app/onboarding";
}

export function setupDestination() {
  const params = new URLSearchParams(location.search);
  const next = params.get("next");
  const path = next === "storyboard" && readResearchLocation(params) ? "/app/storyboard" : next === "outreach" ? "/app/outreach" : "/app";
  for (const key of ["next", "signin", "sourceError", "step"]) params.delete(key);
  return params.size ? `${path}?${params}` : path;
}

/**
 * The other workspace pages wait until the profile is confirmed. The research home ("/app") never waits: it is where
 * Scout greets the owner and they can talk to it straight after signing in (owner decision, 10 Dec 2026).
 * Business calls stay open once a profile exists, including a draft and after onboarding, so the owner can switch to them.
 */
export function blocksUntilProfileConfirmed(path: string, profile: { confirmed: boolean } | null): boolean {
  const page = path.replace(/\/$/, "") || "/";
  if (page === "/app") return false;
  if (page === "/app/outreach" && profile) return false;
  return !profile?.confirmed;
}

export function publicSource(url?: string): string | undefined {
  if (!url) return undefined;
  try {
    const parsed = new URL(url);
    if (["http:", "https:"].includes(parsed.protocol) && !parsed.username && !parsed.password &&
        !/\.(?:example|invalid|test|localhost)$/.test(parsed.hostname)) return parsed.href;
  } catch {
    return undefined;
  }
}
