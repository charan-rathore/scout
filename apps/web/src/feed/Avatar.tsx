import type { PublicBusiness } from "@scout/contracts";
import { apiUrl } from "../lib/api";
import { initialOf } from "../lib/feed";

const PX = { sm: 40, md: 56, lg: 96 } as const;

/** A business's picture on the feed: its logo, or the first letter of its name until the owner adds one. */
export function Avatar({ business, size = "md" }: { business: PublicBusiness; size?: "sm" | "md" | "lg" }) {
  return (
    <span className={`avatar avatar-${size}`} aria-hidden>
      {business.logoPath ? <img src={apiUrl(business.logoPath)} alt="" width={PX[size]} height={PX[size]} loading="lazy" /> : initialOf(business.name)}
    </span>
  );
}
