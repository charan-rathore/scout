/* Pieces the setup screens share: Scout's bubble, the matched listing to confirm, and the wait while a shop is read. */
import type { ReactNode } from "react";
import type { StreetReport } from "@scout/contracts";
import { Bird } from "../landing/Bird";
import { api } from "../lib/api";
import { isMapsLink } from "../lib/onboarding-intent";
import "../styles/setup.css";

export type Gaze = "scan" | "left" | "right" | undefined;
export type ShopFound = Pick<StreetReport, "mode" | "shop">["shop"] & { mapsUrl: string };

/** Scout and what it is saying. A live caption keeps one box however long Scout talks, and isn't read out twice. */
export function SayBubble({ children, look, live, listening }: { children: ReactNode; look?: Gaze; live?: boolean; listening?: boolean }) {
  return (
    <div className={listening ? "setup-say is-listening" : "setup-say"}>
      <span className="setup-say-bird"><Bird size={44} tile={false} look={look} title="Scout" /></span>
      <div className={live ? "setup-bubble is-live" : "setup-bubble"} aria-live={live ? "off" : "polite"}><div>{children}</div></div>
    </div>
  );
}

/** The shop's Maps listing from its name and area. Throws a sentence for the owner when there is no real listing to use. */
export async function lookUpShop(query: string): Promise<ShopFound> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 12_000);
  try {
    const found = await api.shopLookup(query, controller.signal);
    if (found.mode !== "live") throw new Error("This server returned replay data, not a real shop. Use the demo or paste a link instead.");
    const { mapsUrl } = found.shop;
    if (!mapsUrl || !isMapsLink(mapsUrl)) throw new Error("Scout couldn’t verify a Maps listing. Try the shop name and area again, or paste its link.");
    return { ...found.shop, mapsUrl };
  } catch (e) {
    if (controller.signal.aborted) throw new Error("The lookup took too long. Try again, or paste your Maps link.");
    throw e;
  } finally {
    window.clearTimeout(timer);
  }
}

export function ShopMatch({ shop }: { shop: ShopFound }) {
  return (
    <div className="shop-match" role="group" aria-label="Is this your shop?">
      <strong>{shop.title}</strong>
      <p>{shop.address ?? "Check the listing before continuing."}</p>
      <a href={shop.mapsUrl} target="_blank" rel="noreferrer">Check Google Maps</a>
    </div>
  );
}

const READS = { website: ["What you sell", "How you talk", "Your Maps listing"], maps: ["Name and address", "Rating and reviews", "Your website"], both: ["Name and address", "Rating and reviews", "What you sell"] };

/** The wait while the shop is read. The server answers once, so nothing is ticked off before it has. */
export function ReadingShop({ name, from, sample }: { name?: string; from: keyof typeof READS; sample?: boolean }) {
  return (
    <div className="shop-reading" role="status" aria-live="polite">
      <span className="setup-ring" aria-hidden="true"><Bird size={96} tile={false} look="scan" /></span>
      <h2>{name ? `Reading ${name}` : "Reading your shop"}</h2>
      <ul>{READS[from].map((item) => <li key={item}><span aria-hidden="true" />{item}<small>looking</small></li>)}</ul>
      {sample && <p>Sample shop. Nothing is being looked up.</p>}
    </div>
  );
}
