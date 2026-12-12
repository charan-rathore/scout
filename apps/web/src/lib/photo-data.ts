/** Long edge of an uploaded photo. Enough for a reference, and small enough to send from a phone. */
const MAX_EDGE = 1600;

/** What the picker may take: any image or video, nothing else. */
export const MEDIA_ACCEPT = "image/*,video/*";

const IMAGE_EXT = /\.(jpe?g|png|webp|gif|bmp|avif|heic|heif|tiff?)$/i;
const VIDEO_EXT = /\.(mp4|mov|m4v|webm|3gp|mkv|avi)$/i;

/**
 * Images and videos only. Decided by the file's type, and by its name when a phone gives no type; a PDF, a document or
 * anything else is refused before a byte is read. (The server checks the bytes again, so a renamed file still fails.)
 */
export function mediaKind(file: { name: string; type: string }): "image" | "video" | null {
  const type = file.type.toLowerCase();
  if (type.startsWith("image/") && type !== "image/svg+xml") return "image";
  if (type.startsWith("video/")) return "video";
  if (type && type !== "application/octet-stream") return null;
  return IMAGE_EXT.test(file.name) ? "image" : VIDEO_EXT.test(file.name) ? "video" : null;
}

/** A still from about a third of the way in (at most 2 s), drawn in the browser: the video itself never leaves the phone. */
async function videoFrame(file: File): Promise<ImageBitmap> {
  const url = URL.createObjectURL(file);
  try {
    const video = document.createElement("video");
    video.muted = true; video.playsInline = true; video.preload = "auto"; video.src = url;
    await new Promise<void>((ok, fail) => {
      const t = setTimeout(() => fail(new Error("timeout")), 10_000);
      video.onloadedmetadata = () => { video.currentTime = Math.min(2, (video.duration || 0) / 3); };
      video.onseeked = () => { clearTimeout(t); ok(); };
      video.onerror = () => { clearTimeout(t); fail(new Error("unreadable")); };
    });
    return await createImageBitmap(video);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/**
 * A photo or a video as base64 JPEG, resized in the browser so a 12 MB phone picture uploads as a few hundred KB. A
 * video gives one still frame (Scout stores pictures; whole clips are not uploaded yet).
 */
export async function photoData(file: File): Promise<string> {
  const kind = mediaKind(file);
  if (!kind) throw new Error(`${file.name} isn’t a photo or a video. PDFs and documents can’t be used here.`);
  const bitmap = await (kind === "video" ? videoFrame(file) : createImageBitmap(file)).catch(() => {
    throw new Error(kind === "video"
      ? `Scout couldn’t open the video ${file.name}. Try an MP4 or MOV, or a photo.`
      : `Scout couldn’t open ${file.name} in this browser. Try a JPG or PNG; iPhone HEIC photos open in Safari.`);
  });
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const context = canvas.getContext("2d")!;
  // JPEG has no transparency: without this a cut-out product would land on black.
  context.fillStyle = "white";
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return canvas.toDataURL("image/jpeg", 0.86).split(",")[1]!;
}
