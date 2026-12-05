import assert from "node:assert/strict";
import { extract } from "@scout/compiler";

// A blinded judge found a candidate that applied one clause's negation to
// every brand in the same utterance. Keep this check separate from the frozen
// VOICE-03 rubric that produced the finding.
for (const text of ["लैक्मे दिखाओ, न्यूट्रोजीना नहीं", "न्यूट्रोजीना नहीं, लैक्मे दिखाओ"]) {
  assert.deepEqual(extract(text).exclude, ["Neutrogena"], text);
}
