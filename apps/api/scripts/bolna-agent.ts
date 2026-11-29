/**
 * Create the Scout phone agent on Bolna. DRY RUN by default: prints the agent definition and sends nothing.
 *   PUBLIC_URL=https://your-scout-api tsx --env-file=.env.local scripts/bolna-agent.ts            # preview
 *   PUBLIC_URL=https://your-scout-api tsx --env-file=.env.local scripts/bolna-agent.ts --apply    # create it (does not place a call)
 */
import { createAgent, scoutAgentConfig } from "../src/bolna.js";

const publicUrl = process.env.PUBLIC_URL;
if (!publicUrl) throw new Error("Set PUBLIC_URL to the public base URL of the Scout API (Bolna's servers must be able to reach it).");
const config = scoutAgentConfig({ publicUrl });

if (!process.argv.includes("--apply")) {
  console.log(JSON.stringify(config, null, 2));
  console.log("\nDry run: nothing was sent. Add --apply to create the agent (this never places a call).");
} else {
  const key = process.env.BOLNA_API_KEY;
  if (!key) throw new Error("BOLNA_API_KEY is not set.");
  const { agent_id } = await createAgent(key, config);
  console.log(`Created Bolna agent ${agent_id}. Put it in your env as BOLNA_AGENT_ID. No call was placed.`);
}
