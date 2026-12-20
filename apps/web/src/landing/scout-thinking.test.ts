import { describe, expect, it, afterEach } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ScoutThinking } from "./ScoutThinking";
import { emptyProgress } from "./street-viz";

const render = (progress: ReturnType<typeof emptyProgress>) =>
  renderToStaticMarkup(createElement(ScoutThinking, { progress, query: "sunscreen shops in Jaipur" }));

const withPhrase = () => ({ ...emptyProgress(), phrases: ["white cast", "smells good"] });
const withShop = () => ({ ...emptyProgress(), shop: { title: "Ajanta Sweets", address: "Civil Lines, Jaipur" } as never });

afterEach(() => { delete (globalThis as { localStorage?: unknown }).localStorage; });

describe("the wait names what Scout found", () => {
  it("quotes the customer's phrase when reviews are in", () => {
    const html = render(withPhrase());
    expect(html).toContain("A review mentions “white cast”");
    expect(html).toContain("Which photo would show a customer what that means?");
  });

  it("names the shop and asks for the address when there is no phrase yet", () => {
    const html = render(withShop());
    expect(html).toContain("I found Ajanta Sweets");
    expect(html).toContain("Check the address so we read the right shop’s reviews.");
  });

  it("renders the same line in Hindi when the owner reads Hindi", () => {
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: () => "hi" };
    const phrase = render(withPhrase());
    expect(phrase).toContain("रिव्यू में “white cast” मिला");
    const shop = render(withShop());
    expect(shop).toContain("Ajanta Sweets मिला");
  });

  it("says nothing when it has found nothing yet", () => {
    expect(render(emptyProgress())).not.toContain('role="status"');
  });
});
