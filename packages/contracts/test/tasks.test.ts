import { describe, expect, it } from "vitest";
import { CONTRACTS_VERSION, CreateInvestigationOp, TASK_LABEL, TaskKind } from "../src/index.js";

describe("search trends task kind (0.25.0)", () => {
  it("is a task kind with a human label", () => {
    const [major, minor] = CONTRACTS_VERSION.split(".").map(Number);
    expect(major! > 0 || minor! >= 25).toBe(true);
    expect(TaskKind.parse("search_trends")).toBe("search_trends");
    expect(TASK_LABEL.search_trends).toBe("Search trends");
  });

  it("can be requested, and the earlier kinds still parse", () => {
    const op = CreateInvestigationOp.parse({
      operation: "create_investigation",
      scope: { objective: "mithai demand", market: "IN", category: "mithai", topics: [], brandOrigin: "any", currency: "INR", exclude: [] },
      requestedTasks: ["comparable_ads", "consumer_discussions", "price_check", "search_trends"],
    });
    expect(op.requestedTasks).toHaveLength(4);
  });
});
