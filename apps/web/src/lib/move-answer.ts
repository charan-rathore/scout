import type { StreetReport, WeeklyMove } from "@scout/contracts";

/**
 * "Iss hafte kya promote karu?" said in the workspace comes back as an investigation view that also carries the move (MOVE-02).
 * That view is the Rewind record of the move, not research to open, so the workspace shows the move's spoken line instead of
 * replacing the investigation the owner is looking at. Returns undefined for every ordinary reply.
 */
export function moveAnswer(reply: unknown): WeeklyMove | undefined {
  const r = reply as { move?: Partial<WeeklyMove>; revision?: { operation?: { operation?: string } } } | null;
  if (!r || r.revision?.operation?.operation !== "weekly_move") return undefined;
  return typeof r.move?.spoken === "string" && r.move.spoken ? (r.move as WeeklyMove) : undefined;
}

/**
 * The street report a weekly-move reply was built from (kept on its revision since 0.15.0, STREET-03), so the workspace can show the same
 * card as the home page: the reasons with their receipts and the shops nearby. Undefined for older revisions, which show the spoken line only.
 */
export function moveStreet(reply: unknown): StreetReport | undefined {
  const r = reply as { revision?: { street?: { report?: StreetReport } } } | null;
  const report = r?.revision?.street?.report;
  return report && Array.isArray(report.rivals) && report.shop ? report : undefined;
}
