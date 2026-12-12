import { describe, expect, it } from "vitest";
import { coverage, nextQuestion, shouldEnrich, SLOTS, type FundamentalsInput } from "../src/fundamentals.js";

const base = (over: Partial<FundamentalsInput> = {}): FundamentalsInput => ({
  profile: {},
  facts: [],
  asked: [],
  declined: [],
  ...over,
});

describe("coverage", () => {
  it("calls every area unknown when the owner has said nothing", () => {
    const areas = coverage(base());
    expect(areas.map((a) => a.state)).toEqual(["unknown", "unknown", "unknown"]);
    expect(areas.every((a) => a.because.length === 0)).toBe(true);
  });

  it("fills money.what-sells from the listing's offerings and price range, with no owner input", () => {
    const areas = coverage(base({ profile: { offerings: ["kaju katli", "motichoor laddoo"], priceRange: { min: 400, max: 900 } } }));
    const money = areas.find((a) => a.area === "money")!;
    expect(money.because.join(" ")).toContain("money.what-sells");
    expect(money.state).toBe("thin");
  });

  it("treats a price the owner said as what sells, and keeps money thin until the margin is known", () => {
    const areas = coverage(base({ facts: [{ kind: "price", text: "Kaju katli 900 rupaye kilo" }] }));
    const money = areas.find((a) => a.area === "money")!;
    expect(money.filled).toBe(1);
    expect(money.state).toBe("thin");
  });

  it("calls money known once the owner has said what they keep on an item", () => {
    const areas = coverage(
      base({ facts: [{ kind: "price", text: "kaju 900 rupaye, lagat 600, bachta 300" }] }),
    );
    const money = areas.find((a) => a.area === "money")!;
    expect(money.state).toBe("known");
    expect(money.because.join(" ")).toContain("money.margin");
  });

  it("fills customers.who-buys from the profile's audience", () => {
    const areas = coverage(base({ profile: { audience: "office workers buying gifts" } }));
    const customers = areas.find((a) => a.area === "customers")!;
    expect(customers.filled).toBe(1);
    expect(customers.state).toBe("thin");
  });

  it("fills market.rivals from the rivals the listing already names", () => {
    const areas = coverage(base({ profile: { competitors: ["Ramkoomal Sweets"] } }));
    const market = areas.find((a) => a.area === "market")!;
    expect(market.because.join(" ")).toContain("market.rivals");
  });

  it("does not count a fact of the wrong kind toward an area", () => {
    const areas = coverage(base({ facts: [{ kind: "timing", text: "subah 8 baje khulta hai" }] }));
    expect(areas.every((a) => a.filled === 0)).toBe(true);
  });
});

describe("nextQuestion", () => {
  it("asks the heaviest question in the thinnest area", () => {
    const q = nextQuestion(base());
    expect(q?.slot.id).toBe("money.margin");
    expect(q?.because).toContain("money");
  });

  it("moves to the next thinnest area once money has one answer", () => {
    const q = nextQuestion(base({ facts: [{ kind: "price", text: "Kaju katli 900 rupaye kilo" }] }));
    expect(q?.slot.id).toBe("customers.who-buys");
  });

  it("never asks the same question twice", () => {
    const input = base({ asked: [{ id: "money.margin" }] });
    const q = nextQuestion(input);
    expect(q?.slot.id).not.toBe("money.margin");
    expect(q?.slot.area).toBe("money");
  });

  it("never asks a question the owner waved off", () => {
    const q = nextQuestion(base({ declined: ["money.margin"] }));
    expect(q?.slot.id).toBe("money.what-sells");
  });

  it("drops an area after the owner has waved off two questions in it", () => {
    const q = nextQuestion(base({ declined: ["money.margin", "money.what-sells"] }));
    expect(q?.slot.area).toBe("customers");
  });

  it("stops when every area is covered", () => {
    const input = base({
      profile: { offerings: ["laddoo"], priceRange: { min: 400, max: 900 }, audience: "families", competitors: ["Ramkoomal"] },
      facts: [
        { kind: "price", text: "laddoo 400 rupaye kilo, lagat 300, bachta 100" },
        { kind: "customer", text: "ghar ke liye zyada lete hain" },
        { kind: "result", text: "purane customer hi lautte hain" },
        { kind: "note", text: "paas mein Ramkoomal wahan 380 mein deta hai" },
      ],
    });
    expect(coverage(input).every((a) => a.state === "known")).toBe(true);
    expect(nextQuestion(input)).toBeNull();
  });

  it("stops at the question ceiling", () => {
    const asked = SLOTS.slice(0, 3).map((s) => ({ id: s.id }));
    expect(nextQuestion(base({ asked, maxQuestions: 3 }))).toBeNull();
  });

  it("stops after three declines anywhere", () => {
    expect(nextQuestion(base({ declined: ["money.margin", "customers.who-buys", "market.rival-price"] }))).toBeNull();
  });

  it("gives the same answer for the same state", () => {
    const input = base({ facts: [{ kind: "customer", text: "office wale gifting ke liye lete hain" }] });
    expect(nextQuestion(input)?.slot.id).toBe(nextQuestion(input)?.slot.id);
  });

  it("only offers a question the owner can answer in one line", () => {
    const q = nextQuestion(base());
    expect(q?.slot.oneLine).toBe(true);
  });
});

describe("shouldEnrich", () => {
  it("says keep asking while one more answer would change the decision", () => {
    const d = shouldEnrich(base());
    expect(d.enrich).toBe(false);
    expect(d.because).toContain("money.margin");
  });

  it("goes to enrichment when the owner has waved off three questions", () => {
    const d = shouldEnrich(base({ declined: ["money.margin", "customers.who-buys", "market.rival-price"] }));
    expect(d.enrich).toBe(true);
    expect(d.because).toContain("three");
  });

  it("goes to enrichment when the areas are covered", () => {
    const d = shouldEnrich(
      base({
        profile: { offerings: ["laddoo"], priceRange: { min: 400, max: 900 }, audience: "families", competitors: ["Ramkoomal"] },
        facts: [
          { kind: "price", text: "laddoo 400 rupaye, lagat 300, bachta 100" },
          { kind: "customer", text: "ghar ke liye zyada" },
          { kind: "result", text: "purane customer" },
          { kind: "note", text: "paas mein Ramkoomal 380 mein deta hai" },
        ],
      }),
    );
    expect(d.enrich).toBe(true);
    expect(d.because).toContain("covered");
  });
});
