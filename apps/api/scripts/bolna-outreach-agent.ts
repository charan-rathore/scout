/**
 * Create the B2B outreach caller on Bolna. DRY RUN by default: prints the definition and sends nothing.
 *   tsx --env-file=../../.env.local scripts/bolna-outreach-agent.ts           # preview
 *   tsx --env-file=../../.env.local scripts/bolna-outreach-agent.ts --apply   # create it (places no call)
 * Put the printed agent id in BOLNA_OUTREACH_AGENT_ID, and the team's own phones in OUTREACH_TEST_NUMBERS: the server dials
 * only those for real. Calls to businesses found by the search are simulated.
 * To change the existing agent in place (same id, no env change), use --update instead of --apply:
 *   tsx --env-file=../../.env.local scripts/bolna-outreach-agent.ts --update "$BOLNA_OUTREACH_AGENT_ID"
 * Bolna replaces the whole config; a webhook already set on the agent is kept.
 */
import { createAgent, getAgent, keepWebhook, outreachAgentConfig, updateAgent } from "../src/bolna.js";

const config = outreachAgentConfig();
const updateAt = process.argv.indexOf("--update");
if (updateAt >= 0) {
  const id = process.argv[updateAt + 1];
  if (!id || id.startsWith("--")) throw new Error("--update needs the agent id, e.g. --update \"$BOLNA_OUTREACH_AGENT_ID\".");
  const key = process.env.BOLNA_API_KEY;
  if (!key) throw new Error("BOLNA_API_KEY is not set.");
  const live = await getAgent(key, id);
  await updateAgent(key, id, keepWebhook(config, live));
  console.log(`Updated Bolna agent ${id} (${live.agent_name ?? "unnamed"}) in place. The agent id is unchanged. No call was placed.`);
} else if (!process.argv.includes("--apply")) {
  console.log(JSON.stringify(config, null, 2));
  console.log("\nDry run: nothing was sent. Add --apply to create the agent, or --update <agent id> to change an existing one (neither places a call).");
} else {
  const key = process.env.BOLNA_API_KEY;
  if (!key) throw new Error("BOLNA_API_KEY is not set.");
  const { agent_id } = await createAgent(key, config);
  console.log(`Created Bolna agent ${agent_id}. Put it in your env as BOLNA_OUTREACH_AGENT_ID. No call was placed.`);
}
