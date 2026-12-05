import { compile, compileRules, extract } from "@scout/compiler";
import { ResearchOp, Scope, type ResearchOp as Op } from "@scout/contracts";

const scope = Scope.parse({
  objective: "Compare sunscreen", category: "sunscreen", market: "IN", currency: "INR",
  brandOrigin: "any", topics: [], exclude: ["Nivea"],
});
const current = { revision: 2, parentRevision: 1, scope };
const cases = [
  { group: "direct", text: "सनस्क्रीन विज्ञापन, लैक्मे नहीं", expected: ["Lakmé"] },
  { group: "direct", text: "सनस्क्रीन विज्ञापन, न्यूट्रोजीना को हटाओ", expected: ["Neutrogena"] },
  { group: "direct", text: "सनस्क्रीन विज्ञापन, मिनिमलिस्ट मत दिखाओ", expected: ["Minimalist"] },
  { group: "revise", text: "लैक्मे नहीं, लैक्मे मत दिखाओ", expected: ["Lakmé", "Nivea"] },
  { group: "revise", text: "न्यूट्रोजीना को हटाओ और मिनिमलिस्ट नहीं", expected: ["Minimalist", "Neutrogena", "Nivea"] },
  { group: "classify", text: "सनस्क्रीन, लैक्मे दिखाओ", expected: [] },
  { group: "classify", text: "सनस्क्रीन, कल्पितब्रांड नहीं", expected: [] },
  { group: "classify", text: "सनस्क्रीन, अलैक्मे नहीं", expected: [] },
  { group: "classify", text: "सनस्क्रीन, लैक्मेटेस्ट नहीं", expected: [] },
  { group: "compatibility", text: "सनस्क्रीन, ५०० रुपये से कम, लैक्मे नहीं, customer reviews", expected: ["Lakmé"] },
  { group: "compatibility", text: "sunscreen ads, not Lakmé", expected: ["Lakmé"] },
] as const;

function names(op: Op) {
  if (op.operation === "create_investigation") return op.scope.exclude;
  if (op.operation === "revise_investigation") return op.scopePatch.exclude ?? [];
  return [];
}

const eq = (actual: readonly string[], expected: readonly string[]) =>
  JSON.stringify([...actual].sort()) === JSON.stringify([...expected].sort());

const observations = cases.map(({ group, text, expected }) => {
  const op = ResearchOp.parse(compileRules(text, group === "revise" ? { current } : {}));
  const actual = group === "classify" ? extract(text).exclude : names(op);
  const mixed = text.includes("५००");
  const preserved = !mixed || (op.operation === "create_investigation" && op.scope.priceMax === 500
    && op.scope.objective === text && op.requestedTasks.includes("consumer_discussions"));
  return { group, text, op, actual, passed: eq(actual, expected) && preserved };
});

const text = "लैक्मे नहीं, कस्टमर रिव्यूज़";
const modelResult = await compile(text, { current }, {
  name: "empty-proposal",
  propose: async () => ({ operation: "revise_investigation", baseRevision: 2, scopePatch: {}, preserve: [], requestedTasks: [] }),
});
const op = ResearchOp.parse(modelResult.op);
console.log(JSON.stringify([
  ...observations,
  { group: "revise", text, op, actual: names(op), passed: eq(names(op), ["Nivea", "Lakmé"]) },
]));
