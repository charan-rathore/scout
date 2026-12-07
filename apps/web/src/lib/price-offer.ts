/** Owner-entered offer. No provider price is inferred, and a draft is not an order. */
export type OfferInput = {
  product: string; price: string; cost: string; stock: string; until: string;
  comparisonPrice: string; comparisonSource: string; comparisonArea: string; checkedAt: string; samePack: boolean;
};
export const emptyOffer: OfferInput = { product: "", price: "", cost: "", stock: "", until: "", comparisonPrice: "", comparisonSource: "", comparisonArea: "", checkedAt: "", samePack: false };
export function paise(value: string): number | null {
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(value.trim())) return null;
  const [whole, fraction = ""] = value.trim().split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}
const rupees = (n: number) => "₹" + (n / 100).toLocaleString("en-IN", { maximumFractionDigits: 2 });
export function buildOffer(input: OfferInput, now: number, lang: "hi-IN" | "en-IN") {
  const product = input.product.trim();
  const price = paise(input.price), cost = paise(input.cost);
  const stock = Number(input.stock), until = Date.parse(input.until);
  if (!product || product.length > 100 || /[\r\n]/.test(product)) return { error: "Enter the product, brand and pack size." } as const;
  if (price === null || cost === null || price <= cost) return { error: "Selling price must exceed your per-unit cost, including variable costs." } as const;
  if (!/^\d{1,5}$/.test(input.stock) || stock < 1) return { error: "Enter available stock (at least one unit)." } as const;
  if (!Number.isFinite(until) || until <= now || until > now + 7 * 86400000) return { error: "Choose an expiry within the next seven days." } as const;
  const compare = paise(input.comparisonPrice), checked = Date.parse(input.checkedAt);
  const comparison = input.samePack && compare !== null && compare > price && !!input.comparisonSource.trim() && !!input.comparisonArea.trim() &&
    Number.isFinite(checked) && checked <= now && now - checked <= 86400000;
  const when = new Date(until).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }) + " IST";
  const line = comparison ? (lang === "hi-IN"
    ? `दुकानदार द्वारा जाँची गई वस्तु की कीमत: ${input.comparisonSource.trim()} (${input.comparisonArea.trim()}) ${rupees(compare!)}। ${rupees(compare! - price)} कम। डिलीवरी/अन्य शुल्क शामिल नहीं।`
    : `Owner-checked item price: ${input.comparisonSource.trim()} (${input.comparisonArea.trim()}) ${rupees(compare!)} — ${rupees(compare! - price)} less here. Delivery and other fees excluded.`) : "";
  const message = (lang === "hi-IN"
    ? [`आज दुकान पर: ${product} — ${rupees(price)}`, line, `उपलब्ध स्टॉक तक, ${when} तक। दुकान से लें। रिज़र्व करने के लिए जवाब दें। ऑफ़र बंद करने के लिए STOP लिखें।`]
    : [`At our shop: ${product} — ${rupees(price)}`, line, `Pickup only. While stocks last, until ${when}. Reply to reserve; reply STOP to stop offers.`]).filter(Boolean).join("\n");
  return { message, contribution: price - cost, savings: comparison ? compare! - price : null, until, checkedUntil: comparison ? checked + 86400000 : null } as const;
}
export const offerShareLink = (message: string) => "https://wa.me/?text=" + encodeURIComponent(message);
