import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isDeepStrictEqual } from "node:util";

const languages = ["hi-IN", "hinglish", "en-IN"];
const criticalNames = new Set([
  "operation", "category", "topics", "brandOrigin", "exclude", "priceMin", "priceMax", "currency",
  "baseRevision", "targetRevision", "preserve", "requestedTasks", "reason",
]);
const tokens = (text) => text.normalize("NFKC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

function distance(expected, actual) {
  let row = actual.map((_, i) => i + 1);
  row.unshift(0);
  for (const [i, word] of expected.entries()) {
    const next = [i + 1];
    for (const [j, candidate] of actual.entries()) {
      next.push(Math.min(row[j + 1] + 1, next[j] + 1, row[j] + Number(word !== candidate)));
    }
    row = next;
  }
  return row[actual.length];
}

const check = (condition, message) => {
  if (!condition) throw new Error(message);
};
const record = (value) => value && typeof value === "object" && !Array.isArray(value);
const opaqueId = (value) => typeof value === "string" && /^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/.test(value);
const metric = (count, total) => ({ count, total, rate: total ? count / total : null });
const quantile = (sorted, p) => sorted.length ? sorted[Math.ceil(p * sorted.length) - 1] : null;
const milliseconds = (value) => Number.isFinite(value) && value >= 0;

export function score(references, runs) {
  check(Array.isArray(references) && references.length && Array.isArray(runs) && runs.length, "Expected nonempty references and runs.");
  const cases = new Map();
  for (const reference of references) {
    check(record(reference) && opaqueId(reference.id) && !cases.has(reference.id), "Reference IDs must be unique opaque IDs.");
    check(reference.origin === "human" && reference.consented === true && reference.independentlyLabelled === true, "Only consented, independently labelled human speech is eligible.");
    check(languages.includes(reference.language) && opaqueId(reference.inputId) && typeof reference.transcript === "string" && tokens(reference.transcript).length, "Invalid reference language, input ID or transcript.");
    check(record(reference.fields) && Object.keys(reference.fields).every((name) => criticalNames.has(name)) && typeof reference.fields.operation === "string" && reference.fields.operation.length > 0 && typeof reference.requiresConfirmation === "boolean", "Reference needs intended operation fields and confirmation policy.");
    cases.set(reference.id, reference);
  }
  const providers = new Set();
  return runs.map((run) => {
    check(record(run) && opaqueId(run.id) && !providers.has(run.id) && Array.isArray(run.observations), "Run IDs must be unique opaque IDs.");
    providers.add(run.id);
    const observations = new Map();
    for (const observation of run.observations) {
      check(record(observation) && cases.has(observation.id) && !observations.has(observation.id), "Each observation must reference a unique known case.");
      const reference = cases.get(observation.id);
      check(observation.inputId === reference.inputId, "Observation input differs from the reference cohort.");
      check(typeof observation.transcript === "string" && record(observation.fields), "Observation needs a transcript and observed operation fields.");
      check(milliseconds(observation.speechEndMs) && (observation.submittedMs === null || milliseconds(observation.submittedMs)) && (observation.transcriptReadyMs === null || (milliseconds(observation.transcriptReadyMs) && observation.transcriptReadyMs >= observation.speechEndMs)), "Invalid observation timestamps.");
      check(typeof observation.appliedWithoutConfirmation === "boolean" && Array.isArray(observation.playback) && observation.playback.every((p) => record(p) && opaqueId(p.revision) && opaqueId(p.activeRevision)), "Invalid confirmation or playback observations.");
      observations.set(observation.id, observation);
    }
    check(observations.size === cases.size, "Every run must observe the same complete cohort. Record failures explicitly.");
    function summarize(selected) {
      let words = 0, edits = 0, fields = 0, correct = 0, premature = 0, submitted = 0;
      let confirmations = 0, falseConfirmations = 0, played = 0, stale = 0;
      const latencies = [];
      const fieldResults = new Map();
      for (const [id, ref] of selected) {
        const observed = observations.get(id);
        const expectedWords = tokens(ref.transcript);
        words += expectedWords.length;
        edits += distance(expectedWords, tokens(observed.transcript));
        for (const [name, expected] of Object.entries(ref.fields)) {
          const match = Object.hasOwn(observed.fields, name) && isDeepStrictEqual(observed.fields[name], expected);
          const count = fieldResults.get(name) ?? { correct: 0, total: 0 };
          count.correct += Number(match);
          count.total++;
          fieldResults.set(name, count);
          fields++;
          correct += Number(match);
        }
        if (observed.submittedMs !== null) {
          submitted++;
          premature += Number(observed.submittedMs < observed.speechEndMs);
        }
        if (ref.requiresConfirmation) {
          confirmations++;
          falseConfirmations += Number(observed.appliedWithoutConfirmation);
        }
        played += observed.playback.length;
        stale += observed.playback.filter((item) => item.revision !== item.activeRevision).length;
        if (observed.transcriptReadyMs !== null) latencies.push(observed.transcriptReadyMs - observed.speechEndMs);
      }
      latencies.sort((a, b) => a - b);
      return {
        cases: selected.length, wordError: metric(edits, words), criticalFields: metric(correct, fields),
        byField: Object.fromEntries([...fieldResults].map(([name, count]) => [name, metric(count.correct, count.total)])),
        transcriptLatencyMs: { count: latencies.length, p50: quantile(latencies, 0.50), p95: quantile(latencies, 0.95) },
        prematureSubmission: metric(premature, submitted), falseConfirmation: metric(falseConfirmations, confirmations),
        stalePlayback: metric(stale, played),
      };
    }
    const cohort = [...cases];
    return { id: run.id, overall: summarize(cohort), byLanguage: Object.fromEntries(languages.map((lang) => [lang, summarize(cohort.filter(([, ref]) => ref.language === lang))])) };
  });
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    check(process.argv.length === 5, "Usage: node evals/voice/score.mjs references.json observations.json frozen-reference-sha256");
    const bytes = await readFile(process.argv[2]);
    const referenceSha256 = createHash("sha256").update(bytes).digest("hex");
    check(process.argv[4] === referenceSha256, "Reference hash differs from the frozen human labels.");
    const result = score(JSON.parse(bytes), JSON.parse(await readFile(process.argv[3], "utf8")));
    console.log(JSON.stringify({ referenceSha256, runs: result }, null, 2));
  } catch (error) {
    console.error(error instanceof SyntaxError ? "Invalid JSON input." : error.message);
    process.exitCode = 1;
  }
}
