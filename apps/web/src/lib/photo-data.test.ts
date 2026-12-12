import { describe, expect, it } from "vitest";
import { mediaKind } from "./photo-data";

const f = (name: string, type = "") => ({ name, type });

describe("uploads take images and videos only", () => {
  it("takes every kind of picture", () => {
    for (const [n, t] of [["a.jpg", "image/jpeg"], ["a.png", "image/png"], ["a.webp", "image/webp"], ["a.gif", "image/gif"], ["a.heic", "image/heic"], ["a.avif", "image/avif"], ["IMG_1.HEIC", ""], ["photo.jpeg", "application/octet-stream"]] as const)
      expect(mediaKind(f(n, t)), n).toBe("image");
  });
  it("takes videos", () => {
    for (const [n, t] of [["a.mp4", "video/mp4"], ["a.mov", "video/quicktime"], ["a.webm", "video/webm"], ["VID.3gp", ""], ["clip.MOV", "application/octet-stream"]] as const)
      expect(mediaKind(f(n, t)), n).toBe("video");
  });
  it("refuses PDFs, documents, SVG and anything else, even when named like a picture", () => {
    for (const [n, t] of [["menu.pdf", "application/pdf"], ["menu.jpg.pdf", "application/pdf"], ["a.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"], ["a.xlsx", ""], ["a.txt", "text/plain"], ["logo.svg", "image/svg+xml"], ["fake.jpg", "application/pdf"], ["a.zip", "application/zip"], ["noext", ""], ["song.mp3", "audio/mpeg"]] as const)
      expect(mediaKind(f(n, t)), n).toBeNull();
  });
});
