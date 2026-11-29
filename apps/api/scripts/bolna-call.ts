/**
 * Place ONE demo call from the Scout phone agent. DRY RUN by default: shows what would be sent and places nothing.
 *   tsx --env-file=.env.local scripts/bolna-call.ts --to +91XXXXXXXXXX            # preview
 *   tsx --env-file=.env.local scripts/bolna-call.ts --to +91XXXXXXXXXX --go        # dial
 * Refuses between 22:00 and 08:00 India time unless --override-quiet-hours is added (a person asked not to be called at night).
 */
import { isE164, isQuietHours, placeCall } from "../src/bolna.js";
import { signSession } from "../src/phone.js";

const arg = (n: string) => {
  const i = process.argv.indexOf(n);
  return i >= 0 ? process.argv[i + 1] : undefined;
};
const to = arg("--to");
if (!to || !isE164(to)) throw new Error("Pass --to in E.164 format, e.g. --to +919876543210.");
const agentId = arg("--agent") ?? process.env.BOLNA_AGENT_ID;
const secret = process.env.PHONE_SESSION_SECRET;
const key = process.env.BOLNA_API_KEY;
if (!agentId) throw new Error("Set BOLNA_AGENT_ID (or pass --agent).");
if (!secret) throw new Error("Set PHONE_SESSION_SECRET (the same value the Scout API runs with).");
if (!key) throw new Error("BOLNA_API_KEY is not set.");

const quiet = isQuietHours();
const masked = `${to.slice(0, 3)}${"*".repeat(Math.max(0, to.length - 6))}${to.slice(-3)}`;
console.log(`Agent ${agentId} -> ${masked} | India quiet hours (22:00 to 08:00): ${quiet ? "YES" : "no"}`);

if (!process.argv.includes("--go")) {
  console.log("Dry run: no call placed. Add --go to dial.");
} else if (quiet && !process.argv.includes("--override-quiet-hours")) {
  console.log("Refusing to call during quiet hours. Run again in the morning, or add --override-quiet-hours if the person said it is fine.");
  process.exitCode = 2;
} else {
  const r = await placeCall(key, { agentId, to, session: signSession(secret), from: process.env.BOLNA_FROM_NUMBER || undefined });
  console.log(`Call ${r.status}. execution_id=${r.execution_id}`);
}
