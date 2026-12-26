/** What setup actually sends to PUT /v1/business/profile. A field in that body is an edit, so a list nobody touched must not be there. */
import { createElement, type FormEvent } from "react";
import { renderToString } from "react-dom/server";
import { BusinessProfile, type ProfileEditInput } from "@scout/contracts";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import SetupSteps from "./SetupSteps";

const seen = vi.hoisted(() => ({
  sent: [] as unknown[],
  openEditor: false,
  confirmByVoice: undefined as undefined | (() => Promise<unknown>),
  confirm: undefined as undefined | (() => void),
  submit: undefined as undefined | ((event: unknown) => void),
}));

// There is no DOM here, so the handlers are taken from the elements as the component renders them.
vi.mock("react/jsx-runtime", async (original) => {
  const real = await original<Record<string, (...args: unknown[]) => unknown>>();
  const spy = (make: string) => (type: unknown, props: Record<string, unknown>, ...rest: unknown[]) => {
    if (type === "button" && props["data-guide"] === "next") seen.confirm = props.onClick as () => void;
    if (type === "form") seen.submit = props.onSubmit as (event: unknown) => void;
    return real[make]!(type, props, ...rest);
  };
  return { ...real, jsx: spy("jsx"), jsxs: spy("jsxs") };
});
vi.mock("react/jsx-dev-runtime", async (original) => {
  const real = await original<Record<string, (...args: unknown[]) => unknown>>();
  return {
    ...real,
    jsxDEV: (type: unknown, props: Record<string, unknown>, ...rest: unknown[]) => {
      if (type === "button" && props["data-guide"] === "next") seen.confirm = props.onClick as () => void;
      if (type === "form") seen.submit = props.onSubmit as (event: unknown) => void;
      return real.jsxDEV!(type, props, ...rest);
    },
  };
});
vi.mock("./useStepsGuide", () => ({
  useStepsGuide: (args: { editing: boolean; onEdit: () => void; onConfirm: () => Promise<unknown> }) => {
    seen.confirmByVoice = args.onConfirm;
    if (seen.openEditor && !args.editing) args.onEdit();
    return { available: false, note: "", view: undefined, finish: () => undefined };
  },
}));
vi.mock("../lib/api", () => ({ api: { editProfile: async (edit: unknown) => { seen.sent.push(edit); return edit; } } }));
vi.mock("../lib/accounts", () => ({ currentAccountType: () => undefined, currentWorkspace: () => undefined }));
vi.mock("../lib/sound", () => ({ play: () => undefined }));
vi.mock("../landing/LiveMap", () => ({ mapEmbedUrl: () => "about:blank" }));

const drafted = BusinessProfile.parse({
  id: "bp_1", projectId: "p", name: "Masala & Co. Café", category: "Cafe", tone: "Warm",
  offerings: ["filter coffee", "masala chai"], languages: ["Hindi", "English"], competitors: ["Third Wave"],
  customerVoice: [{ theme: "slow when busy", sentiment: "negative", quotes: [{ text: "The service was very slow", source: "Google Maps" }] }],
  createdAt: "2026-12-26T00:00:00.000Z", updatedAt: "2026-12-26T00:00:00.000Z",
});

function setUp() {
  renderToString(createElement(SetupSteps, {
    profile: drafted, lookNow: false, readStreet: false, nextPage: "/app",
    onProfile: () => undefined, onRefresh: () => undefined,
  }));
}

/** Submits the edit form with every input as drafted, except the ones given. */
function saveForm(changed: Partial<Record<keyof ProfileEditInput, string>>) {
  const inputs: Record<string, string> = {
    name: drafted.name, category: drafted.category!, summary: "", offerings: drafted.offerings.join("\n"), tone: drafted.tone!,
    languages: drafted.languages.join("\n"), audience: "", competitors: drafted.competitors.join("\n"), ...changed,
  };
  vi.stubGlobal("FormData", class { get(key: string) { return inputs[key] ?? null; } });
  seen.openEditor = true;
  setUp();
  seen.submit!({ preventDefault: () => undefined, currentTarget: {} } as unknown as FormEvent);
}

describe("saving the profile during setup", () => {
  beforeEach(() => {
    Object.assign(seen, { sent: [], openEditor: false, confirm: undefined, submit: undefined, confirmByVoice: undefined });
    vi.stubGlobal("location", { search: "?step=details", href: "http://scout.test/app/setup?step=details", assign: () => undefined });
    vi.useFakeTimers();
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it("confirming sends only the confirmation", () => {
    setUp();
    seen.confirm!();
    expect(seen.sent).toStrictEqual([{ confirmed: true }]);
  });

  it("confirming by voice sends only the confirmation", async () => {
    setUp();
    await seen.confirmByVoice!();
    expect(seen.sent).toStrictEqual([{ confirmed: true }]);
  });

  it("editing one field sends only that field", () => {
    saveForm({ tone: "Playful" });
    expect(seen.sent).toStrictEqual([{ tone: "Playful" }]);
  });

  it("clearing a list on purpose still sends the empty list", () => {
    saveForm({ competitors: "" });
    expect(seen.sent).toStrictEqual([{ competitors: [] }]);
  });
});
