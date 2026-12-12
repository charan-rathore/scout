import { CASTING_LINE, direction, type StoryboardInput } from "@scout/creative";
import { describe, expect, it, vi } from "vitest";
import { openAiCreative } from "../src/ai/openai-creative.js";

const shot = { beat: "hook", seconds: 3, visual: "Close on a steel tumbler of filter coffee." } as const;
const input: StoryboardInput = {
  idea: "Open on the coffee pour",
  language: "hi-IN",
  direction: direction({ city: "Bengaluru", category: "café" }),
  sparks: [{ format: "guess-before-you-see", hook: "a this-or-that choice" }],
  business: { name: "Sample café", offerings: ["Filter coffee"], languages: ["Hindi"], customerVoice: [] },
  research: { question: "Coffee ads that work", subject: "Coffee ads", angles: [], evidence: [], insights: [] },
};
const completed = (value: unknown) => Response.json({
  status: "completed",
  output: [{ type: "reasoning" }, { type: "message", content: [{ type: "output_text", text: JSON.stringify(value) }] }],
});

describe("OpenAI creative prompting", () => {
  it("tells a video prompt where its scene sits between the others, and leaves the still prompt alone", async () => {
    const send = vi.fn<typeof fetch>().mockImplementation(async () => completed({ prompt: "p" }));
    const model = openAiCreative("test-key", send);
    const link = { before: "A hand rests on the closed box.", after: "The open box, a bite taken." };
    await model.writeShot("video", { ...shot, ...link });
    await model.writeShot("image", { ...shot, ...link });
    const sent = send.mock.calls.map(([, request]) => JSON.parse(String(request?.body)));
    expect(JSON.parse(sent[0].input[1].content)).toEqual({ ...shot, ...link });
    expect(sent[0].input[0].content).toMatch(/never slow motion/);
    expect(JSON.parse(sent[1].input[1].content)).toEqual(shot);
  });

  it("sends all three tasks to Sol with high reasoning, scoped directions and strict JSON", async () => {
    const proposal = { title: "First pour", shots: [{ ...shot, voiceover: "कॉफ़ी तैयार?", onScreenText: null, claims: [] }] };
    const prompt = { prompt: "Frame the steel tumbler as the coffee pours." };
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(completed(proposal))
      .mockResolvedValueOnce(completed(prompt))
      .mockResolvedValueOnce(completed(prompt));
    const model = openAiCreative("test-key", send);
    const signal = new AbortController().signal;
    expect(await model.storyboard.write(input)).toEqual(proposal);
    expect(await model.writeShot("image", shot)).toBe(prompt.prompt);
    expect(await model.writeShot("video", shot, signal)).toBe(prompt.prompt);
    expect(send.mock.calls[2]?.[1]?.signal).toBe(signal);
    const requests = send.mock.calls.map(([url, request], i) => {
      expect(url).toBe("https://api.openai.com/v1/responses");
      const body = JSON.parse(String(request?.body));
      expect(body).toMatchObject({
        model: "gpt-6.2-sol", reasoning: { effort: "high" }, store: false,
        input: [{ role: "developer" }, { role: "user" }],
        text: { format: { type: "json_schema", strict: true, schema: { additionalProperties: false } } },
      });
      expect(JSON.parse(body.input[1].content)).toEqual(i === 0 ? input : shot);
      expect(body.temperature).toBeUndefined();
      expect(body.tools).toBeUndefined();
      return body;
    });
    expect(requests.map((request) => request.text.format.name)).toEqual(["storyboard", "image_prompt", "video_prompt"]);
    expect(requests[0].input[0].content).toContain("copied WORD FOR WORD");
    expect(requests[1].input[0].content).toContain(CASTING_LINE);
    expect(requests[2].input[0].content).toContain("one continuous take");
  });

  it("shows the storyboard writer the business's photos beside the brief", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValueOnce(completed({ title: "t", shots: [] }));
    await openAiCreative("test-key", send).storyboard.write(input, [{ mimeType: "image/jpeg", bytes: Buffer.from("shop") }]);
    const { content } = JSON.parse(String(send.mock.calls[0]?.[1]?.body)).input[1];
    expect(content[0]).toEqual({ type: "input_image", detail: "low", image_url: `data:image/jpeg;base64,${Buffer.from("shop").toString("base64")}` });
    expect(JSON.parse(content[1].text)).toEqual(input);
  });

  it("gives a shot prompt the whole reel, the business and every picture behind a label, the opening still in full detail", async () => {
    const send = vi.fn<typeof fetch>().mockImplementation(async () => completed({ prompt: "p" }));
    const pic = (text: string) => ({ mimeType: "image/png" as const, bytes: Buffer.from(text) });
    const reel = { title: "First pour", idea: "Open on the coffee pour", language: "hi-IN", shots: [{ n: 1, ...shot, voiceover: "कॉफ़ी तैयार?" }] };
    await openAiCreative("test-key", send).writeShot("video", { n: 1, ...shot, voiceover: "कॉफ़ी तैयार?", after: "The first sip." }, undefined, {
      reel, business: { name: "Sample café", offerings: ["Filter coffee"] }, direction: input.direction,
      owner: Array.from({ length: 8 }, (_, i) => pic(`owner ${i}`)),
      frames: [{ role: "opening", shot: 1, image: pic("still 1") }, { role: "next", shot: 2, image: pic("still 2") }],
    });
    const body = JSON.parse(String(send.mock.calls[0]?.[1]?.body));
    expect(body.input[0].content).toMatch(/Owner's photo/);
    expect(body.input[0].content).toMatch(/opening frame/);
    // The craft rule: a photographed product is named, not redescribed, so the model keeps the real one (craft.ts).
    expect(body.input[0].content).toMatch(/plain name/);
    expect(body.input[0].content).toMatch(/never re-describe its colours, shape, packaging or count/);
    const content = body.input[1].content as Array<{ type: string; text?: string; detail?: string; image_url?: string }>;
    const brief = JSON.parse(content[0]!.text!.replace(/^Brief \(scene data\):\n/, ""));
    expect(brief).toMatchObject({ shot: { n: 1, voiceover: "कॉफ़ी तैयार?", after: "The first sip." }, reel, business: { name: "Sample café" }, direction: input.direction });
    const labels = content.filter((part) => part.type === "input_text").slice(1).map((part) => part.text);
    expect(labels).toEqual([
      ...Array.from({ length: 6 }, (_, i) => `Owner's photo ${i + 1} (a real photo of this business):`),
      "This shot's still (its opening frame, already generated):",
      "Next shot's still (shot 2, already generated):",
    ]);
    const images = content.filter((part) => part.type === "input_image");
    expect(images.map((part) => part.detail)).toEqual([...Array(6).fill("low"), "high", "low"]);
    expect(images[6]!.image_url).toBe(`data:image/png;base64,${Buffer.from("still 1").toString("base64")}`);
  });

  it("rejects partial responses and prompts that ask to lighten skin", async () => {
    const send = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(Response.json({ status: "incomplete", output: [] }))
      .mockResolvedValueOnce(completed({ prompt: "Make her skin look lighter." }));
    const model = openAiCreative("test-key", send);
    await expect(model.storyboard.write(input)).rejects.toThrow("did not complete");
    await expect(model.writeShot("image", shot)).rejects.toThrow("unusable shot prompt");
  });
});
