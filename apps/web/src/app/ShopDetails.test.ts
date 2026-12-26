import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { BusinessProfile } from "@scout/contracts";
import { describe, expect, it } from "vitest";
import { ShopDetails, singleFieldChange } from "./ShopDetails";

const profile = BusinessProfile.parse({
  id: "bp_shop",
  projectId: "p_shop",
  name: "Masala & Co. Café",
  category: "Café",
  tone: "Warm and unhurried",
  offerings: ["Filter coffee", "Masala chai", "Ragi pancakes"],
  languages: ["English", "Hindi", "Kannada"],
  competitors: ["Third Wave"],
  location: { address: "12th Main Rd, Indiranagar", city: "Indiranagar" },
  priceRange: { min: 0 },
  fieldSources: { offerings: "website", tone: "website", languages: "website", location: "maps" },
  confirmed: true,
  createdAt: "2026-12-26T00:00:00.000Z",
  updatedAt: "2026-12-26T00:00:00.000Z",
});

describe("singleFieldChange", () => {
  it("returns undefined when the value did not change", () => {
    expect(singleFieldChange("tone", "Warm and unhurried", profile)).toBeUndefined();
    expect(singleFieldChange("offerings", "Filter coffee\nMasala chai\nRagi pancakes", profile)).toBeUndefined();
    expect(singleFieldChange("address", "12th Main Rd, Indiranagar", profile)).toBeUndefined();
  });

  it("sends only the edited scalar field without touching lists", () => {
    expect(singleFieldChange("tone", "Playful and quick", profile)).toStrictEqual({ tone: "Playful and quick" });
  });

  it("sends only the edited list field without touching other lists", () => {
    expect(singleFieldChange("offerings", "Filter coffee\nCold brew", profile)).toStrictEqual({
      offerings: ["Filter coffee", "Cold brew"],
    });
  });

  it("preserves city when updating the address", () => {
    expect(singleFieldChange("address", "100 Feet Rd, Indiranagar", profile)).toStrictEqual({
      location: { city: "Indiranagar", address: "100 Feet Rd, Indiranagar" },
    });
  });

  it("allows deliberately clearing a list while leaving all other fields absent", () => {
    expect(singleFieldChange("competitors", "  \n ", profile)).toStrictEqual({ competitors: [] });
  });
});

describe("ShopDetails", () => {
  it("shows sources beside values, hides zero prices, and hides Edit in demo mode", () => {
    const html = renderToString(createElement(ShopDetails, {
      profile,
      busy: false,
      readOnly: false,
      onSaveField: async () => undefined,
      onEditAll: () => undefined,
      onError: () => undefined,
    }));
    expect(html).toContain("Sells");
    expect(html).toContain("Website");
    expect(html).toContain("Google Maps");
    expect(html).not.toContain("Price range");
    expect(html).toContain("Edit all details");

    const demoHtml = renderToString(createElement(ShopDetails, {
      profile,
      busy: false,
      readOnly: true,
      onSaveField: async () => undefined,
      onEditAll: () => undefined,
      onError: () => undefined,
    }));
    expect(demoHtml).not.toContain("Edit Sells");
    expect(demoHtml).not.toContain("Edit all details");
  });
});
