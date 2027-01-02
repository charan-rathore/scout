import { readFileSync } from "node:fs";
import { SETUP_BOXES } from "@scout/onboarding/setup-form";
import { describe, expect, it } from "vitest";

const gate = readFileSync(new URL("../src/app/AccountGate.tsx", import.meta.url), "utf8");

describe("the setup form and Scout's guide share one list of boxes", () => {
  it("puts the fields on screen from that list, so their order cannot drift from the guide's", () => {
    expect(gate).toContain("{SETUP_BOXES.map(({ id }) => <Fragment key={id}>{fields[id]}</Fragment>)}");
  });

  it("names each input and labels it as the list does", () => {
    for (const box of SETUP_BOXES) {
      expect(gate).toContain(`name="${box.input}"`);
      expect(gate.toLowerCase()).toContain(box.label.toLowerCase());
    }
  });
});
