/**
 * Create the B2B outreach caller on Bolna. DRY RUN by default: prints the definition and sends nothing.
 *   tsx --env-file=../../.env.local scripts/bolna-outreach-agent.ts           # preview
 *   tsx --env-file=../../.env.local scripts/bolna-outreach-agent.ts --apply   # create it (places no call)
 * Put the printed agent id in BOLNA_OUTREACH_AGENT_ID, and the team's own phones in OUTREACH_TEST_NUMBERS: the server dials
 * only those for real. Calls to businesses found by the search are simulated.
 */
import { createAgent, outreachAgentConfig } from "../src/bolna.js";

const config = outreachAgentConfig();
if (!process.argv.includes("--apply")) {
  console.log(JSON.stringify(config, null, 2));
  console.log("\nDry run: nothing was sent. Add --apply to create the agent (this never places a call).");
} else {
  const key = process.env.BOLNA_API_KEY;
  if (!key) throw new Error("BOLNA_API_KEY is not set.");
  const { agent_id } = await createAgent(key, config);
  console.log(`Created Bolna agent ${agent_id}. Put it in your env as BOLNA_OUTREACH_AGENT_ID. No call was placed.`);
}
