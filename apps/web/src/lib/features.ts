/**
 * Features that exist but are switched off in part of the product.
 *
 * Business calls (Scout phoning other businesses for the owner) are open to any signed-in business from the top right
 * of the workspace and the Tools menu (owner decision, 11 Dec 2026). The public landing page still leaves them out,
 * to keep the one-shop story there; build with VITE_SCOUT_BUSINESS_CALLS=on to show that section.
 */
export const businessCallsShown = import.meta.env.VITE_SCOUT_BUSINESS_CALLS === "on";
