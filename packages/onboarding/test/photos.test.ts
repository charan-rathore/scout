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

  it("without an id, takes the listing with exactly that name, even when a longer one comes first", async () => {
    const send = vi.fn<typeof fetch>()
      .mockImplementationOnce(async () => reply({ local_results: [{ title: "New Ajanta Sweets", place_id: "new" }, { title: "Ajanta Sweets", place_id: "ChIJ2" }] }))
      .mockImplementationOnce(async () => reply(listing));
    const found = await createTregTools({ token: "t", fetchImpl: send }).placePhotos!({ name: "Ajanta Sweets", city: "Bareilly" });
    expect(found).toMatchObject({ costMicro: 300 });
    expect(String(send.mock.calls[1]![0])).toContain("place_id=ChIJ2");
  });

  it("accepts a partial name only when the listing has the same website", async () => {
    const look = async (website: string | undefined, listed: string | undefined) => {
      const send = vi.fn<typeof fetch>()
        .mockImplementationOnce(async () => reply({ place_results: { title: "Ajanta Sweets - Civil Lines", place_id: "ChIJ3", website: listed } }))
        .mockImplementation(async () => reply(listing));
      const { images } = await createTregTools({ token: "t", fetchImpl: send }).placePhotos!({ name: "Ajanta Sweets", website });
      return images.length > 0;
    };
    expect(await look("https://www.ajanta.example/", "http://ajanta.example/civil-lines")).toBe(true);
    expect(await look("https://ajanta.example/", "https://newajanta.example/")).toBe(false);
    expect(await look("https://ajanta.example/", undefined)).toBe(false);
    expect(await look(undefined, undefined)).toBe(false);
    // two shops on one platform do not share a website
    expect(await look("https://instagram.com/ajantasweets", "https://www.instagram.com/newajanta/")).toBe(false);
    expect(await look("https://instagram.com/ajantasweets", "https://www.instagram.com/ajantasweets/")).toBe(true);
  });

  it("returns image search results with their thumbnails", async () => {
    const send = vi.fn<typeof fetch>().mockResolvedValue(reply({ images: [{ imageUrl: "https://a.example/1.jpg", thumbnailUrl: "https://t.example/1" }, { title: "no address" }] }));
    const found = await createTregTools({ token: "t", fetchImpl: send }).imageSearch!("Ajanta Sweets Bareilly");
    expect(found.images).toEqual([{ url: "https://a.example/1.jpg", thumbnail: "https://t.example/1" }]);
    expect(JSON.parse(String(send.mock.calls[0]![1]?.body))).toMatchObject({ q: "Ajanta Sweets Bareilly", num: 10 });
  });
});
