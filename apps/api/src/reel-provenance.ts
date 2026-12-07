import type { ExecutionMode, Storyboard } from "@scout/contracts";

/** The part of an investigation view that says where a reel's research came from. */
export interface ReelSources {
  revision: { street?: { report: { mode: ExecutionMode } } };
  runs: Array<{ mode: ExecutionMode }>;
  evidence: Array<{ provenance: { mode: ExecutionMode } }>;
}

export interface ReelProvenanceDeps {
  /** The reel's investigation revision. Throws when it can't be read. */
  sources(projectId: string, investigationId: string, revision: number): Promise<ReelSources>;
  /** The modes the owner's profile was read in (a profile made from the sample is a sample). */
  profileModes(projectId: string): Promise<ExecutionMode[]>;
}

/**
 * Whether a reel contains recorded sample research (FEED-02, AGENTS.md: label live and replay accurately). Read from what the reel was
 * built from: the research runs and evidence of its revision, the street report a weekly move came from, and the profile. It is
 * never the server's mode *today*: storyboards and videos outlive a switch between replay and live, so a reel made on the sample and
 * posted after going live is still the sample, and live research is never labelled replay because the server was in replay when it
 * was posted. One replay input makes the reel replay. With no readable source there is no proof it was live, so it says replay.
 */
export async function reelIsReplay(d: ReelProvenanceDeps, projectId: string, board: Pick<Storyboard, "investigationId" | "revision">): Promise<boolean> {
  const research: ExecutionMode[] = [];
  try {
    const s = await d.sources(projectId, board.investigationId, board.revision);
    if (s.revision.street) research.push(s.revision.street.report.mode);
    research.push(...s.runs.map((r) => r.mode), ...s.evidence.map((e) => e.provenance.mode));
  } catch {
    // an unreadable revision is not evidence of live research
  }
  if (research.length === 0) return true;
  // a failed profile read is not swallowed: better the publish fails and is retried than a wrong label is stored for good
  return [...research, ...(await d.profileModes(projectId))].includes("replay");
}
