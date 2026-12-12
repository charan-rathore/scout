#!/usr/bin/env node
/**
 * Live regression: the checks a mentor's off-script use would make, run against a deployed Scout.
 *
 *   node scripts/live-check.mjs https://scout-cloud.vercel.app          # all checks
 *   node scripts/live-check.mjs https://scout-cloud.vercel.app --quick  # health, one lookup, voice
 *
 * Every case has a time budget. A case passes only if the answer is right AND inside its budget. Exit code 1 on any
 * failure, so CI and the morning-of check can gate on it. Places no phone calls and posts nothing anywhere.
 *
 * The same `runLiveChecks(base, fetch)` runs in a browser console on the deployed page (paste the function), which is
 * how it is run where the build machine cannot reach the site.
 */

export const CASES = [
  { id: "health", budgetMs: 4000, run: async (api) => {
    const h = await api.json("GET", "/v1/health");
    // EXPECT_COMMIT (CI sets it to main's head) turns a stale deploy into a failure instead of a silent mismatch.
    const want = (globalThis.process?.env?.EXPECT_COMMIT ?? "").slice(0, 7);
    const fresh = !want || h.commit === want;
    return { ok: h.ok === true && h.mode === "live" && fresh, detail: `commit=${h.commit ?? "?"}${want && !fresh ? ` (main is ${want}: live is stale)` : ""} mode=${h.mode} provider=${h.provider} store=${String(h.store).slice(0, 12)} web=${h.webEnrichment ?? "-"} call=${h.moveCall ?? "-"}` };
  } },
  ...[
    ["lookup: name + area", "Ajanta Sweets, Civil Lines, Bareilly", /ajanta/i],
    ["lookup: typo", "ajanta sweet bareily", /ajanta/i],
    ["lookup: Hindi", "अजंता स्वीट्स बरेली", /ajanta/i],
    ["lookup: well-known, other city", "Karachi Bakery, Banjara Hills, Hyderabad", /karachi/i],
    ["lookup: street address", "Kali Bari Road, Shyam Ganj, Bareilly 243005", /./],
    ["lookup: Maps place URL", "https://www.google.com/maps/place/Karachi+Bakery/@17.4126,78.4482,17z", /karachi/i],
    ["lookup: Maps ?q= share link", "https://www.google.com/maps?q=Karachi+Bakery,+Banjara+Hills,+Hyderabad&entry=ttu", /karachi/i],
  ].map(([id, query, want]) => ({ id, budgetMs: 45000, run: async (api) => {
    const r = await api.raw("POST", "/v1/weekly-move", { query });
    const body = await r.json().catch(() => ({}));
    const title = body?.report?.shop?.title ?? "";
    const move = body?.move?.promote?.what ?? "";
    return { ok: r.ok && want.test(title) && !!move, detail: r.ok ? `${title} → ${move}` : `${r.status} ${body?.error?.message ?? ""}`.slice(0, 120) };
  } })),
  { id: "lookup: nonsense is refused kindly and fast", budgetMs: 25000, run: async (api) => {
    const r = await api.raw("POST", "/v1/weekly-move", { query: "qzxv plmok" });
    const b = await r.json().catch(() => ({}));
    const msg = b?.error?.message ?? "";
    return { ok: r.status >= 400 && r.status < 500 && msg.length > 20 && !/stack|undefined|TypeError/i.test(msg), detail: `${r.status} ${msg.slice(0, 100)}` };
  } },
  { id: "lookup: empty is refused at once", budgetMs: 3000, run: async (api) => {
    const r = await api.raw("POST", "/v1/weekly-move", { query: "" });
    return { ok: r.status === 400, detail: String(r.status) };
  } },
  { id: "stream: events arrive and end", budgetMs: 50000, run: async (api) => {
    const r = await api.raw("POST", "/v1/weekly-move/stream", { query: "Ajanta Sweets, Civil Lines, Bareilly" });
    const text = await r.text();
    const steps = (text.match(/"type":"step"/g) ?? []).length;
    const done = /"type":"(done|result)"/.test(text);
    return { ok: r.ok && steps > 0 && done, detail: `${steps} steps, ${done ? "finished" : "no final event"}` };
  } },
  { id: "voice: Scout speaks", budgetMs: 9000, run: async (api, ctx) => {
    const r = await api.raw("POST", "/v1/ai/speak", { text: "Namaste ji, main Scout. Ajanta Sweets, Bareilly.", lang: "hi-IN" });
    const buf = await r.arrayBuffer();
    ctx.audio = { buf, type: r.headers.get("content-type") ?? "audio/mpeg" };
    return { ok: r.ok && buf.byteLength > 5000, detail: `${r.status} ${Math.round(buf.byteLength / 1024)} KB` };
  } },
  { id: "voice: Scout hears (round trip)", budgetMs: 9000, run: async (api, ctx) => {
    if (!ctx.audio) return { ok: false, detail: "no audio from the speak check" };
    const r = await api.raw("POST", "/v1/ai/transcribe?lang=hi-IN&script=roman", ctx.audio.buf, ctx.audio.type);
    const b = await r.json().catch(() => ({}));
    return { ok: r.ok && /ajanta|scout|namaste/i.test(b.text ?? ""), detail: `${r.status} "${String(b.text ?? b?.error?.message ?? "").slice(0, 80)}"` };
  } },
  { id: "call: refuses a bad number without dialling", budgetMs: 4000, run: async (api) => {
    const r = await api.raw("POST", "/v1/move/call", { phone: "12345", shop: "Test", promote: "Test" });
    return { ok: r.status === 400 || r.status === 404, detail: r.status === 404 ? "call not switched on (404)" : String(r.status) };
  } },
];

export async function runLiveChecks(base, fetchImpl = fetch, { quick = false } = {}) {
  const api = {
    raw: (method, path, body, type) => fetchImpl(base + path, {
      method,
      headers: body === undefined ? {} : { "content-type": type ?? "application/json" },
      body: body === undefined ? undefined : body instanceof ArrayBuffer ? body : JSON.stringify(body),
    }),
    json: async (method, path, body) => (await api.raw(method, path, body)).json(),
  };
  const pick = quick ? CASES.filter((c) => ["health", "lookup: name + area", "voice: Scout speaks", "voice: Scout hears (round trip)"].includes(c.id)) : CASES;
  const ctx = {};
  const results = [];
  for (const c of pick) {
    const t0 = Date.now();
    let r;
    try {
      r = await Promise.race([c.run(api, ctx), new Promise((_, rej) => setTimeout(() => rej(new Error(`over budget (${c.budgetMs} ms)`)), c.budgetMs + 5000))]);
    } catch (e) {
      r = { ok: false, detail: String(e?.message ?? e).slice(0, 120) };
    }
    const ms = Date.now() - t0;
    const inBudget = ms <= c.budgetMs;
    results.push({ id: c.id, pass: r.ok && inBudget, ms, budgetMs: c.budgetMs, detail: inBudget ? r.detail : `${r.detail} (slow: ${ms} ms > ${c.budgetMs})` });
  }
  return results;
}

const isMain = typeof process !== "undefined" && process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop());
if (isMain) {
  const base = (process.argv[2] ?? process.env.SCOUT_BASE ?? "").replace(/\/$/, "");
  if (!base) {
    console.error("usage: node scripts/live-check.mjs <base-url> [--quick]");
    process.exit(2);
  }
  const results = await runLiveChecks(base, fetch, { quick: process.argv.includes("--quick") });
  for (const r of results) console.log(`${r.pass ? "PASS" : "FAIL"}  ${String(r.ms).padStart(6)} ms  ${r.id.padEnd(46)} ${r.detail}`);
  const failed = results.filter((r) => !r.pass).length;
  console.log(`\n${results.length - failed}/${results.length} passed against ${base}`);
  process.exit(failed ? 1 : 0);
}
