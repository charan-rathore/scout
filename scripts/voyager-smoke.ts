/**
 * First check of a Voyager key, cheapest first:
 *   VOYAGER_API_KEY=... pnpm voyager:smoke            lists video/image models and prices one 5 s clip and one still (no spend)
 *   VOYAGER_API_KEY=... pnpm voyager:smoke --image    also generates one real 9:16 still (about $0.04)
 * Prints model ids, each video model's image field, and the estimate, so VOYAGER_VIDEO_MODEL can be set correctly.
 */
import { writeFileSync } from "node:fs";
import { imageFieldOf, voyagerClient, voyagerImageProvider } from "../apps/api/src/voyager.js";

const apiKey = process.env.VOYAGER_API_KEY;
if (!apiKey) {
  console.error("Set VOYAGER_API_KEY.");
  process.exit(1);
}
const client = voyagerClient({ apiKey });
const imageModel = process.env.VOYAGER_IMAGE_MODEL ?? "nano-banana-2.1";

const list = (await client.models()) as { data?: Array<Record<string, unknown>> } | Array<Record<string, unknown>>;
const models = Array.isArray(list) ? list : list.data ?? [];
const pick = models.filter((m) => /seedance|kling|veo|omni|nano|banana|wan|hailuo/i.test(String(m.id)));
console.log(`${models.length} models on this account. Relevant:`);
for (const m of pick) console.log(`  ${String(m.id).padEnd(32)} ${String(m.type ?? "")} ${JSON.stringify(m.operations ?? "")}`);

const videoModel = process.env.VOYAGER_VIDEO_MODEL ?? String(pick.find((m) => /seedance/i.test(String(m.id)))?.id ?? "seedance-2.0");
const detail = await client.model(videoModel);
console.log(`\n${videoModel}: image field = ${imageFieldOf(detail) ?? "(none found)"}; input keys = ${Object.keys((detail.input_schema as { properties?: object })?.properties ?? {}).join(", ")}`);

console.log("\nEstimate, 5 s 9:16 clip:", JSON.stringify(await client.estimate({ model: videoModel, operation: "image-to-video", input: { prompt: "test", aspect_ratio: "9:16", duration: 5 } }).catch((e) => String(e.detail ?? e))));
console.log("Estimate, one still:", JSON.stringify(await client.estimate({ model: imageModel, operation: "text-to-image", input: { prompt: "test", aspect_ratio: "9:16" } }).catch((e) => String(e.detail ?? e))));

if (process.argv.includes("--image")) {
  const img = await voyagerImageProvider({ apiKey, model: imageModel }).generate("A kirana shop counter in Jaipur at 7 pm, owner arranging diyas and sweet boxes for Diwali, warm tube light.", AbortSignal.timeout(120_000));
  const file = `voyager-smoke.${img.mimeType.split("/")[1]}`;
  writeFileSync(file, img.bytes);
  console.log(`\nWrote ${file} (${img.bytes.length} bytes).`);
}
