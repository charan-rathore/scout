/**
 * What the user was looking at, captured in the browser.
 * The link, title and words go to the server; a screenshot stays in this tab (never uploaded).
 */
export type Capt = {
  id?: string;
  url?: string;
  title?: string;
  selectedText?: string;
  playbackSeconds?: number;
  interval?: [number, number];
  source: "web" | "sample";
  /** Object URL of a screenshot. Local only. */
  image?: string;
};

const PLATFORMS: Array<[RegExp, string]> = [
  [/(^|\.)instagram\.com$/, "Instagram"],
  [/(^|\.)facebook\.com$|(^|\.)fb\.watch$/, "Facebook"],
  [/(^|\.)youtube\.com$|(^|\.)youtu\.be$/, "YouTube"],
  [/(^|\.)amazon\.(in|com)$|(^|\.)amzn\.(in|to)$/, "Amazon"],
  [/(^|\.)flipkart\.com$/, "Flipkart"],
  [/(^|\.)reddit\.com$/, "Reddit"],
  [/(^|\.)x\.com$|(^|\.)twitter\.com$/, "X"],
  [/(^|\.)meesho\.com$/, "Meesho"],
  [/(^|\.)myntra\.com$/, "Myntra"],
];

/** Turn a pasted link into a readable snapshot: platform, kind of page and a title from the path. No network call. */
export function linkSnapshot(raw: string): Capt | null {
  let u: URL;
  try {
    u = new URL(
      /^https?:\/\//i.test(raw.trim()) ? raw.trim() : `https://${raw.trim()}`,
    );
  } catch {
    return null;
  }
  if (!u.hostname.includes(".")) return null;
  const host = u.hostname.replace(/^(www|m)\./, "");
  const platform = PLATFORMS.find(([re]) => re.test(host))?.[1];
  const parts = u.pathname.split("/").filter(Boolean);
  const kind = /\/(reel|reels)\//.test(u.pathname)
    ? "reel"
    : /ads\/library/.test(u.pathname)
      ? "ad in the Ad Library"
      : /\/(shorts|watch)/.test(u.pathname) || host === "youtu.be"
        ? "video"
        : /\/(dp|p|product)\//.test(u.pathname)
          ? "product page"
          : /\/comments\//.test(u.pathname)
            ? "thread"
            : "page";
  const slug = [...parts]
    .reverse()
    .find((p) => /[a-z]-[a-z]/i.test(p) && !/^[A-Z0-9]{8,}$/.test(p));
  const words = slug
    ? decodeURIComponent(slug)
        .replace(/[-_]+/g, " ")
        .replace(/\.\w+$/, "")
        .slice(0, 80)
    : "";
  const title = `${platform ?? host} ${kind}${words ? `: ${words}` : ""}`;
  const t = Number(u.searchParams.get("t")?.replace(/s$/, ""));
  return {
    url: u.toString(),
    title,
    source: "web",
    ...(Number.isFinite(t) && t > 0
      ? {
          playbackSeconds: t,
          interval: [Math.max(0, t - 2), t + 1] as [number, number],
        }
      : {}),
  };
}

/** One frame of a screen, window or tab the user picks. Needs a user gesture; returns null if they cancel. */
export async function grabScreen(): Promise<Blob | null> {
  const md = navigator.mediaDevices as MediaDevices | undefined;
  if (!md?.getDisplayMedia)
    throw new Error(
      "This browser can't capture the screen. Paste a screenshot instead (⌘V / Ctrl V).",
    );
  let stream: MediaStream;
  try {
    stream = await md.getDisplayMedia({ video: true, audio: false });
  } catch {
    return null; // cancelled
  }
  try {
    const video = document.createElement("video");
    video.muted = true;
    video.srcObject = stream;
    await video.play();
    await new Promise((r) => setTimeout(r, 250)); // let the first real frame arrive
    const c = document.createElement("canvas");
    c.width = video.videoWidth;
    c.height = video.videoHeight;
    c.getContext("2d")!.drawImage(video, 0, 0);
    return await new Promise((r) => c.toBlob((b) => r(b), "image/png"));
  } finally {
    stream.getTracks().forEach((t) => t.stop());
  }
}

export const imageFrom = (
  items: DataTransferItemList | FileList | null | undefined,
): File | null => {
  if (!items) return null;
  for (const it of Array.from(items as ArrayLike<DataTransferItem | File>)) {
    const f =
      it instanceof File ? it : it.kind === "file" ? it.getAsFile() : null;
    if (f && f.type.startsWith("image/")) return f;
  }
  return null;
};
