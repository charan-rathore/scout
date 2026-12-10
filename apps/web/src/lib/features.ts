/**
 * Features that exist but are switched off in the product for now. The code and routes stay, so a direct link still
 * works for the team; only the ways in (nav, landing, profile) are hidden.
 *
 * Business calls (Scout phoning other businesses for the owner) are hidden until the team decides whether they fit
 * the one-shop story (owner decision, 10 Dec 2026). Build with VITE_SCOUT_BUSINESS_CALLS=on to show them again.
 */
export const businessCallsShown = import.meta.env.VITE_SCOUT_BUSINESS_CALLS === "on";
