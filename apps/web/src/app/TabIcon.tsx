import type { RailId, TabId } from "../lib/tabs";

type IconId = Exclude<TabId | RailId, "scout">;

/** The tab and rail icons, from the Figma dock (2:412) and rail (2:638), drawn in the label's colour. */
const PATHS: Record<IconId, string> = {
  talk: "M12 3a3 3 0 0 1 3 3v5a3 3 0 0 1-6 0V6a3 3 0 0 1 3-3M5 11a7 7 0 0 0 14 0M12 18v3",
  offer: "M3 4a1 1 0 0 1 1-1h8l9 9-9 9-9-9zM7.5 7.500h.01",
  findings: "M17.5 11a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0M16 16l4.500 4.500",
  reels: "M8 3h8a4 4 0 0 1 4 4v10a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4V7a4 4 0 0 1 4-4M10 9l5 3-5 3z",
  calls: "M5 4h3l2 5-2.5 1.5a11 11 0 0 0 6 6L15 14l5 2v3a2 2 0 0 1-2 2A15 15 0 0 1 3 6a2 2 0 0 1 2-2",
  shop: "M4 10v10h16V10M10 20v-5h4v5M3 10l2-6h14l2 6a3 3 0 0 1-6 0 3 3 0 0 1-6 0 3 3 0 0 1-6 0",
  signin: "M14 4h4a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-4M4 12h11M11 8l4 4-4 4",
};

export function TabIcon({ id }: { id: IconId }) {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[id]} />
    </svg>
  );
}
