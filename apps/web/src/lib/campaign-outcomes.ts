/** Manual, session-only campaign evidence. Never infer exposure, delivery or causality. */
export const channels = ["whatsapp", "status", "reel", "shop"] as const;
export type Channel = typeof channels[number];
export type Source = Channel | "unknown";
export type Model = "first" | "last" | "linear";
export type Campaign = { code: string; message: string; price: number; contribution: number; stock: number; expires: number; shareUntil: number };
export type Inquiry = { ref: string; at: number; codeSource: Source; earlier?: Channel; fulfilledUnits?: number; fulfilledAt?: number };
export const sourceLabels: Record<Source, string> = { whatsapp: "WhatsApp message", status: "WhatsApp Status", reel: "Instagram reel", shop: "In-store card", unknown: "Unknown" };
const suffix: Record<Channel, string> = { whatsapp: "WA", status: "ST", reel: "IG", shop: "QR" };
export const channelCode = (campaign: Campaign, channel: Channel) => campaign.code + "-" + suffix[channel];
export const taggedMessage = (campaign: Campaign, channel: Channel) => campaign.message + "\nRef: " + channelCode(campaign, channel);
/** Customers retype codes on phones: case, spaces, a missing hyphen or a keyboard's en dash must not make a real code "wrong". */
export const normalizeCode = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
export function makeCampaign(input: Omit<Campaign, "code">, code: string): Campaign {
  if (!/^[A-F0-9]{12}$/.test(code) || !Number.isSafeInteger(input.price) || !Number.isSafeInteger(input.contribution) ||
      input.price <= 0 || input.contribution <= 0 || input.contribution > input.price || !Number.isInteger(input.stock) || input.stock < 1 ||
      !Number.isFinite(input.expires) || !Number.isFinite(input.shareUntil) || input.shareUntil > input.expires) throw new Error("Invalid campaign.");
  return { ...input, code };
}
export function recordInquiry(c: Campaign, rows: readonly Inquiry[], ref: string, replyCode: string, earlier: Channel | undefined, now: number): Inquiry[] {
  if (!Number.isFinite(now) || now >= c.expires) throw new Error("Offer expired. Do not record a new inquiry against it.");
  const key = ref.trim().toUpperCase();
  if (!/^[A-Z0-9-]{1,24}$/.test(key)) throw new Error("Use a short anonymous order reference.");
  if (rows.some(r => r.ref === key)) throw new Error("This reference already exists.");
  const raw = normalizeCode(replyCode);
  const source = raw ? channels.find(ch => normalizeCode(channelCode(c, ch)) === raw) : "unknown";
  if (!source) throw new Error("Code is not from this campaign.");
  if (earlier && !channels.includes(earlier)) throw new Error("Invalid earlier source.");
  return [...rows, { ref: key, at: now, codeSource: source, ...(earlier && earlier !== source ? { earlier } : {}) }];
}
export function fulfill(c: Campaign, rows: readonly Inquiry[], ref: string, units: number, now: number): Inquiry[] {
  const key = ref.trim().toUpperCase();
  const row = rows.find(r => r.ref === key);
  if (!row || row.fulfilledUnits !== undefined || !Number.isFinite(now) || now < row.at) throw new Error("No pending inquiry for this reference.");
  const sold = rows.reduce((n, r) => n + (r.fulfilledUnits ?? 0), 0);
  if (!Number.isSafeInteger(units) || units < 1 || units > c.stock - sold) throw new Error("Quantity exceeds remaining campaign stock or is invalid.");
  return rows.map(r => r.ref === key ? { ...r, fulfilledUnits: units, fulfilledAt: now } : r);
}
/** Credit only owner-recorded fulfilled revenue, never a click. Unknown remains a bucket.
 * Linear is equal credit per recorded touch; integer remainder goes to the last touch.
 * An earlier source is customer-reported, not observed; a code can be forwarded. */
export function summarize(c: Campaign, rows: readonly Inquiry[], model: Model) {
  const credit: Record<Source, number> = { whatsapp: 0, status: 0, reel: 0, shop: 0, unknown: 0 };
  let orders = 0, units = 0, revenue = 0, contribution = 0, uncodedRevenue = 0;
  // By the code the customer quoted, whatever the credit model: how many inquiries became fulfilled orders, per channel.
  const funnel: Record<Source, { inquiries: number; orders: number }> = { whatsapp: { inquiries: 0, orders: 0 }, status: { inquiries: 0, orders: 0 }, reel: { inquiries: 0, orders: 0 }, shop: { inquiries: 0, orders: 0 }, unknown: { inquiries: 0, orders: 0 } };
  for (const row of rows) {
    funnel[row.codeSource].inquiries++;
    if (row.fulfilledUnits === undefined) continue;
    funnel[row.codeSource].orders++;
    const value = row.fulfilledUnits * c.price;
    orders++; units += row.fulfilledUnits; revenue += value; contribution += row.fulfilledUnits * c.contribution;
    if (row.codeSource === "unknown") uncodedRevenue += value;
    const path: Source[] = row.earlier ? [row.earlier, row.codeSource] : [row.codeSource];
    if (model === "first") credit[path[0]!] += value;
    else if (model === "last") credit[path[path.length - 1]!] += value;
    else {
      const part = Math.floor(value / path.length);
      path.forEach((s, i) => { credit[s] += i === path.length - 1 ? value - part * i : part; });
    }
  }
  return { inquiries: rows.length, orders, units, revenue, contribution, credit, funnel, mostlyUnattributed: revenue > 0 && uncodedRevenue * 2 >= revenue };
}

/** A week-long offer outlives a tab. Records stay on this device only (anonymous refs, no names or phones), scoped per workspace, and are dropped a week after the offer ends. */
export const storageKey = "scout.campaign.v1";
export const keepAfterExpiry = 7 * 24 * 60 * 60 * 1000;
export type StoredCampaign = { campaign: Campaign; rows: Inquiry[]; rev: number };
export interface CampaignStore {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}
export function campaignStorageKey(scope: string): string {
  const clean = scope.trim();
  if (!clean) throw new Error("Workspace scope required.");
  return `${storageKey}.${clean}`;
}
export const serializeCampaign = (campaign: Campaign, rows: readonly Inquiry[], scope: string, rev = 1) =>
  JSON.stringify({ v: 2, scope, rev, campaign, rows });
/** Returns undefined for anything stale, tampered, cross-workspace or malformed: a bad blob must never crash the page or invent revenue. */
export function restoreCampaign(raw: string | null, now: number, expectedScope: string): StoredCampaign | undefined {
  if (!raw || !expectedScope.trim()) return undefined;
  try {
    const data = JSON.parse(raw);
    if (!data || data.v !== 2 || data.scope !== expectedScope || !Number.isSafeInteger(data.rev) || data.rev < 1 || !Array.isArray(data.rows)) return undefined;
    const { code, ...rest } = data.campaign ?? {};
    const campaign = makeCampaign(rest, code);
    if (!Number.isFinite(now) || now > campaign.expires + keepAfterExpiry) return undefined;
    const rows: Inquiry[] = [];
    let sold = 0;
    for (const r of data.rows) {
      if (!r || typeof r.ref !== "string" || !/^[A-Z0-9-]{1,24}$/.test(r.ref) || rows.some(x => x.ref === r.ref)) return undefined;
      if (r.codeSource !== "unknown" && !channels.includes(r.codeSource)) return undefined;
      if (r.earlier !== undefined && !channels.includes(r.earlier)) return undefined;
      if (!Number.isFinite(r.at)) return undefined;
      if (r.fulfilledUnits !== undefined) {
        if (!Number.isSafeInteger(r.fulfilledUnits) || r.fulfilledUnits < 1 || !Number.isFinite(r.fulfilledAt)) return undefined;
        sold += r.fulfilledUnits;
      }
      rows.push({ ref: r.ref, at: r.at, codeSource: r.codeSource, ...(r.earlier ? { earlier: r.earlier } : {}), ...(r.fulfilledUnits !== undefined ? { fulfilledUnits: r.fulfilledUnits, fulfilledAt: r.fulfilledAt } : {}) });
    }
    if (sold > campaign.stock) return undefined;
    return { campaign, rows, rev: data.rev };
  } catch { return undefined; }
}

export function readCampaign(store: CampaignStore, scope: string, now: number): StoredCampaign | undefined {
  return restoreCampaign(store.getItem(campaignStorageKey(scope)), now, scope);
}
function writeCampaign(store: CampaignStore, scope: string, state: StoredCampaign): StoredCampaign {
  store.setItem(campaignStorageKey(scope), serializeCampaign(state.campaign, state.rows, scope, state.rev));
  return state;
}
export function startCampaignInStore(store: CampaignStore, scope: string, snapshot: Omit<Campaign, "code">, code: string, now: number): { state: StoredCampaign; existed: boolean } {
  const existing = readCampaign(store, scope, now);
  if (existing) return { state: existing, existed: true };
  return { state: writeCampaign(store, scope, { campaign: makeCampaign(snapshot, code), rows: [], rev: 1 }), existed: false };
}
export function recordInquiryInStore(store: CampaignStore, scope: string, ref: string, replyCode: string, earlier: Channel | undefined, now: number): StoredCampaign {
  const latest = readCampaign(store, scope, now);
  if (!latest) throw new Error("Campaign was deleted in another tab.");
  const rows = recordInquiry(latest.campaign, latest.rows, ref, replyCode, earlier, now);
  return writeCampaign(store, scope, { campaign: latest.campaign, rows, rev: latest.rev + 1 });
}
export function fulfillInStore(store: CampaignStore, scope: string, ref: string, units: number, now: number): StoredCampaign {
  const latest = readCampaign(store, scope, now);
  if (!latest) throw new Error("Campaign was deleted in another tab.");
  const rows = fulfill(latest.campaign, latest.rows, ref, units, now);
  return writeCampaign(store, scope, { campaign: latest.campaign, rows, rev: latest.rev + 1 });
}
export function clearCampaignInStore(store: CampaignStore, scope: string): void {
  store.removeItem(campaignStorageKey(scope));
}
