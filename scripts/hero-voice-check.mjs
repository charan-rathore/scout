// Same local setup as hero-check.mjs. Synthetic browser transcripts, no audio or provider traffic.
import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_PATH || "playwright");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const [said, language, reply] of [
    ["", "", ""],
    ["my shop is Ajanta Sweets in Bareilly", "en-IN", "try again later"],
    ["अजंता स्वीट्स बरेली", "hi-IN", "थोड़ी देर"],
    ["meri dukaan ka naam Ajanta Sweets Bareilly hai", "hi-IN", "Thodi der"],
  ]) {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
    const speech = [], errors = [];
    let searches = 0;
    page.on("pageerror", e => errors.push(e.message));
    await page.addInitScript(transcript => {
      window.MediaRecorder = undefined;
      window.SpeechSynthesisUtterance = undefined;
      window.SpeechRecognition = class {
        start() {
          this.onstart();
          this.onresult({ results: [{ isFinal: true, 0: { transcript } }] });
          this.onend();
        }
        stop() {}
        abort() {}
      };
    }, said);
    await page.route("**/v1/**", route => {
      const req = route.request();
      if (req.url().endsWith("/ai/speak")) speech.push(req.postDataJSON());
      if (req.url().endsWith("/weekly-move/stream")) searches++;
      return route.fulfill({ status: 503, json: { error: { code: "provider_unavailable", message: "Lookup unavailable" } } });
    });
    await page.goto(process.env.SCOUT_LOCAL_URL || "http://localhost:5173/");
    await page.locator(said ? ".ha-bird" : ".shop-example").click();
    const error = page.locator(".move-error");
    await error.waitFor({ timeout: 8000 });
    await page.waitForFunction(() => document.activeElement?.matches(".move-error"), null, { timeout: 3000 });
    if (said) await page.waitForLoadState("networkidle");
    const box = await error.boundingBox();
    assert.ok(box.y > 70 && box.y + box.height < 844);
    assert.equal(await page.locator(".ha-here").count(), 0);
    console.log(said || "typed", searches, speech.map(s => s.lang));
    assert.equal(searches, 1);
    assert.equal(speech.length, said ? 3 : 0);
    if (said) {
      assert.equal(speech[1].lang, language);
      assert.equal(speech[2].lang, language);
      assert.ok(speech[2].text.includes(reply));
    }
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
