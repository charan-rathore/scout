/**
 * Create the 3-minute onboarding interview agent on Bolna. DRY RUN by default: prints the definition and sends nothing.
 *   PUBLIC_URL=https://your-scout BOLNA_WEBHOOK_SECRET=<16+ random chars> tsx --env-file=.env.local scripts/bolna-onboarding-agent.ts           # preview
 *   PUBLIC_URL=https://your-scout BOLNA_WEBHOOK_SECRET=<16+ random chars> tsx --env-file=.env.local scripts/bolna-onboarding-agent.ts --apply   # create it (places no call)
 * PUBLIC_URL and BOLNA_WEBHOOK_SECRET are optional; with both, Bolna posts the finished call to Scout. Without them the page polls Bolna instead.
 * Put the printed agent id in BOLNA_ONBOARDING_AGENT_ID.
 * To change the existing agent in place (same id, no env change), use --update instead of --apply:
 *   tsx --env-file=../../.env.local scripts/bolna-onboarding-agent.ts --update "$BOLNA_ONBOARDING_AGENT_ID"
 * Bolna replaces the whole config; a webhook already set on the agent is kept unless PUBLIC_URL and the secret give a new one.
 */
import { createAgent, getAgent, keepWebhook, onboardingAgentConfig, updateAgent } from "../src/bolna.js";

const publicUrl = process.env.PUBLIC_URL?.replace(/\/+$/, "");
const secret = process.env.BOLNA_WEBHOOK_SECRET;
if (secret && secret.length < 16) throw new Error("BOLNA_WEBHOOK_SECRET must be at least 16 characters.");
const config = onboardingAgentConfig({ webhookUrl: publicUrl && secret ? `${publicUrl}/v1/onboarding/call/webhook/${secret}` : undefined });

const updateAt = process.argv.indexOf("--update");
if (updateAt >= 0) {
  const id = process.argv[updateAt + 1];
  if (!id || id.startsWith("--")) throw new Error("--update needs the agent id, e.g. --update \"$BOLNA_ONBOARDING_AGENT_ID\".");
  const key = process.env.BOLNA_API_KEY;
  if (!key) throw new Error("BOLNA_API_KEY is not set.");
  const live = await getAgent(key, id);
  await updateAgent(key, id, keepWebhook(config, live));
  console.log(`Updated Bolna agent ${id} (${live.agent_name ?? "unnamed"}) in place. The agent id is unchanged. No call was placed.`);
} else if (!process.argv.includes("--apply")) {
  const shown = JSON.stringify(config, null, 2).replace(secret ?? "\u0000", "<secret>");
  console.log(shown);
  console.log("\nDry run: nothing was sent. Add --apply to create the agent, or --update <agent id> to change an existing one (neither places a call).");
} else {
  const key = process.env.BOLNA_API_KEY;
  if (!key) throw new Error("BOLNA_API_KEY is not set.");
  const { agent_id } = await createAgent(key, config);
  console.log(`Created Bolna agent ${agent_id}. Put it in your env as BOLNA_ONBOARDING_AGENT_ID. No call was placed.`);
}
