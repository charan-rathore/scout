/**
 * Connect Google Docs for COMPOSIO_USER_ID and make ONE read-only tool call, so you know the Composio path works.
 *   tsx --env-file=../../.env.local scripts/composio-connect.ts
 * If the account is not connected yet, prints a Connect Link, waits for you to authorize it, then retries.
 * Prints only: the link, the connection status, the Composio log ID, and a count. Never the key, never document titles.
 */
import { Composio } from "@composio/core";

const apiKey = process.env.COMPOSIO_API_KEY;
const userId = process.env.COMPOSIO_USER_ID;
if (!apiKey) throw new Error("COMPOSIO_API_KEY is not set (Composio dashboard → your project → Getting Started).");
if (!userId) throw new Error("COMPOSIO_USER_ID is not set. Any stable id for the Scout export user works, e.g. scout-demo.");

const composio = new Composio({ apiKey });
const session = await composio.create(userId, { toolkits: ["googledocs"] });

const READ_ONLY = { query: "", max_results: 1, response_detail: "minimal" }; // one document at most, minimal fields
const call = async () => {
  try {
    return await session.execute("GOOGLEDOCS_SEARCH_DOCUMENTS", READ_ONLY);
  } catch (e) {
    return { data: {}, error: (e as Error).message, logId: "" };
  }
};

let r = await call();
const needsConnect = (e: string | null) => !!e && /connect|no .*account|not authori|auth/i.test(e);
if (r.error && needsConnect(r.error)) {
  const req = await session.authorize("googledocs");
  console.log(`CONNECT_LINK ${req.redirectUrl}`);
  console.log("Open the link, approve Google Docs access, and this script continues by itself (waits up to 10 minutes).");
  await req.waitForConnection(10 * 60 * 1000);
  console.log("Connected.");
  r = await call();
}

const firstArray = (o: unknown): unknown[] | undefined => {
  if (Array.isArray(o)) return o;
  if (o && typeof o === "object") for (const v of Object.values(o)) { const a = firstArray(v); if (a) return a; }
  return undefined;
};
if (r.error) {
  console.log(`FAILED logId=${r.logId || "(none)"} error=${String(r.error).slice(0, 300)}`);
  process.exitCode = 1;
} else {
  console.log(`OK tool=GOOGLEDOCS_SEARCH_DOCUMENTS logId=${r.logId} documentsReturned=${firstArray(r.data)?.length ?? "n/a"}`);
}
