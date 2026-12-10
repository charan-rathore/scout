import { describe, expect, it, vi } from "vitest";
import { createTregTools } from "../src/tools.js";

const reply = (body: unknown) => Response.json(body, { headers: { "x-treg-cost-micro": "150" } });
const listing = {
  place_results: {
    images: [{ title: "All", thumbnail: "https://lh3.googleusercontent.com/p/cover=w408-h306-k-no" }],
    user_reviews: {
      summary: [{ thumbnail: "https://lh3.googleusercontent.com/a/someone=s40" }],
      most_relevant: [{
        user_thumbnail: "https://lh3.googleusercontent.com/a-/someone=s120",
        images: [
          { thumbnail: "https://lh5.googleusercontent.com/grass-cs/dosa=k-no" },
          { thumbnail: "https://lh3.googleusercontent.com/a-/face=k-no" },
          { thumbnail: "https://elsewhere.example/x.jpg" },
        ],
      }],
    },
  },
};

describe("a shop's photos online", () => {
  it("reads the listing's photos at 1280 px and leaves out reviewers' pictures", async () => {
    const send = vi.fn<typeof fetch>().mockImplementation(async () => reply(listing));
    const found = await createTregTools({ token: "t", fetchImpl: send }).placePhotos!({ name: "Ajanta Sweets", placeId: "ChIJ1" });
    expect(found.images.map((i) => i.url)).toEqual([
      "https://lh3.googleusercontent.com/p/cover=w1280-h1280-k-no",
      "https://lh5.googleusercontent.com/grass-cs/dosa=w1280-h1280-k-no",
    ]);
    expect(send).toHaveBeenCalledTimes(1);
    expect(String(send.mock.calls[0]![0])).toContain("/call/litescrape.google.serp.maps?place_id=ChIJ1&type=place&gl=in");
    expect(send.mock.calls[0]![1]?.method).toBe("GET");
  });

  it("without an id, finds the listing by name and ignores a different shop", async () => {
    const send = vi.fn<typeof fetch>().mockImplementation(async () => reply({ local_results: [{ title: "Some Other Bakery", place_id: "x" }] }));
    const tools = createTregTools({ token: "t", fetchImpl: send });
    expect(await tools.placePhotos!({ name: "Ajanta Sweets", city: "Bareilly" })).toMatchObject({ images: [], costMicro: 150 });
    expect(send).toHaveBeenCalledTimes(1);

    send.mockImplementationOnce(async () => reply({ local_results: [{ title: "Ajanta Sweets - Civil Lines", place_id: "ChIJ2" }] }))
      .mockImplementationOnce(async () => reply(listing));
    expect(await tools.placePhotos!({ name: "Ajanta Sweets", city: "Bareilly" })).toMatchObject({ costMicro: 300 });
    expect(String(send.mock.calls.at(-1)![0])).toContain("place_id=ChIJ2");
  });

  it("returns image search results with their thumbnails", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(reply({ images: [{ imageUrl: "https://a.example/1.jpg", thumbnailUrl: "https://t.example/1" }, { title: "no address" }] }));
    const found = await createTregTools({ token: "t", fetchImpl: send }).imageSearch!("Ajanta Sweets Bareilly");
    expect(found.images).toEqual([{ url: "https://a.example/1.jpg", thumbnail: "https://t.example/1" }]);
    expect(JSON.parse(String(send.mock.calls[0]![1]?.body))).toMatchObject({ q: "Ajanta Sweets Bareilly", num: 10 });
  });
});
