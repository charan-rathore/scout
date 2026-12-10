/** Long edge of an uploaded photo. Enough for a reference, and small enough to send from a phone. */
const MAX_EDGE = 1600;

/** A photo file as base64 JPEG, resized in the browser so a 12 MB phone picture uploads as a few hundred KB. */
export async function photoData(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file).catch(() => {
    throw new Error(`Scout couldn’t open ${file.name}. Use a JPG, PNG or WebP photo.`);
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
