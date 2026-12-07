import { dataUrlBytes, MAX_LOGO_BYTES } from "./feed";

/**
 * A logo the API will take: the middle square of the picture, at most 256 px, as a PNG, or as a JPEG when the PNG would be too big.
 * Done here so a phone photo isn't uploaded whole; the API still checks the type and size itself.
 */
export async function logoDataUrl(file: File): Promise<string> {
  if (!/^image\/(png|jpeg|webp)$/.test(file.type)) throw new Error("Choose a PNG, JPEG or WebP picture.");
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error("That picture couldn’t be read. Try another.");
  });
  const side = Math.min(bitmap.width, bitmap.height);
  const size = Math.min(256, side);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = size;
  canvas.getContext("2d")!.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  for (const [type, quality] of [["image/png", undefined], ["image/jpeg", 0.85], ["image/jpeg", 0.6]] as const) {
    const url = canvas.toDataURL(type, quality);
    if (dataUrlBytes(url) <= MAX_LOGO_BYTES) return url;
  }
  throw new Error("That picture is too detailed. Try a simpler one.");
}
