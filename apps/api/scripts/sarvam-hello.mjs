// One Sarvam chat call. Reads SARVAM_API_KEY from the environment; never prints it.
// Run from apps/api:  node --env-file=../../.env.local scripts/sarvam-hello.mjs
import { SarvamAIClient } from "sarvamai";

const apiSubscriptionKey = process.env.SARVAM_API_KEY;
if (!apiSubscriptionKey) {
  console.error("SARVAM_API_KEY is not set. Add it to your .env file and run again.");
  process.exit(1);
}

const client = new SarvamAIClient({ apiSubscriptionKey });
const res = await client.chat.completions({
  model: "sarvam-105b-conversations",
  messages: [{ role: "user", content: "Namaste! In one short sentence, say hello in Hindi and tell me what you can help with." }],
  max_tokens: 120,
});
console.log(res.choices[0]?.message?.content ?? "(empty reply)");
