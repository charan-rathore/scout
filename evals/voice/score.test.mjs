import assert from "node:assert/strict";
import { test } from "vitest";
import { score } from "./score.mjs";

// Synthetic objects exercise the scorer. They are not a human evaluation or public corpus.
const references = [
  { id: "h1", inputId: "input-one", origin: "human", consented: true, independentlyLabelled: true, language: "hi-IN",
    transcript: "पाँच सौ तक", fields: { operation: "revise_investigation", priceMax: 500 }, requiresConfirmation: false },
  { id: "h2", inputId: "input-two", origin: "human", consented: true, independentlyLabelled: true, language: "hinglish",
    transcript: "Nila ko hata do", fields: { operation: "restore_revision", targetRevision: 2 }, requiresConfirmation: true },
];
const observations = [
  { id: "h1", inputId: "input-one", transcript: "पाँच सौ तक।", fields: { operation: "revise_investigation", priceMax: 5000 },
    speechEndMs: 1000, submittedMs: 900, transcriptReadyMs: 1100, appliedWithoutConfirmation: false, playback: [] },
  { id: "h2", inputId: "input-two", transcript: "Neela ko hata do", fields: { operation: "restore_revision", targetRevision: 2 },
    speechEndMs: 2000, submittedMs: 2001, transcriptReadyMs: 2150, appliedWithoutConfirmation: true, playback: [{ revision: "r1", activeRevision: "r2" }] },
];

test("separates transcript errors, critical values, latency and conversational failures", () => {
  const [report] = score(references, [{ id: "fake", observations }]);
  assert.deepEqual(report.overall.wordError, { count: 1, total: 7, rate: 1 / 7 });
  assert.deepEqual(report.overall.criticalFields, { count: 3, total: 4, rate: 0.75 });
  assert.equal(report.overall.byField.priceMax.rate, 0);
  assert.deepEqual(report.overall.transcriptLatencyMs, { count: 2, p50: 100, p95: 150 });
  assert.equal(report.overall.prematureSubmission.rate, 0.5);
  assert.equal(report.overall.falseConfirmation.rate, 1);
  assert.equal(report.overall.stalePlayback.rate, 1);
  assert.equal(report.byLanguage["en-IN"].wordError.rate, null);
  assert.doesNotMatch(JSON.stringify(report), /पाँच|Neela/);
});

test("rejects unconsented, synthetic, duplicate, incomplete and mismatched cohorts", () => {
  const run = { id: "fake", observations };
  assert.throws(() => score([{ ...references[0], consented: false }], [run]), /consented/);
  assert.throws(() => score([{ ...references[0], origin: "synthetic" }], [run]), /human/);
  assert.throws(() => score(references, [{ ...run, observations: observations.slice(0, 1) }]), /complete cohort/);
  assert.throws(() => score(references, [{ ...run, observations: [observations[0], observations[0]] }]), /unique known case/);
  assert.throws(() => score(references, [{ ...run, observations: [{ ...observations[0], inputId: "elsewhere" }] }]), /differs/);
});

test("missing recognition counts as deletion without including it in latency", () => {
  const [report] = score(references.slice(0, 1), [{ id: "fake", observations: [{
    ...observations[0], transcript: "", fields: {}, submittedMs: null, transcriptReadyMs: null,
  }] }]);
  assert.equal(report.overall.wordError.rate, 1);
  assert.equal(report.overall.criticalFields.rate, 0);
  assert.equal(report.overall.prematureSubmission.rate, null);
  assert.deepEqual(report.overall.transcriptLatencyMs, { count: 0, p50: null, p95: null });
});
