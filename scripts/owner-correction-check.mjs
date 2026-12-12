// Run with the local replay API only. Same Playwright setup as hero-check.mjs.
import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_PATH || "playwright");
const url = process.env.SCOUT_LOCAL_URL || "http://localhost:5173";
assert.equal(new URL(url).hostname, "localhost");
assert.equal((await (await fetch(new URL("/v1/health", url))).json()).mode, "replay");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: "reduce" });
    const calls = [], errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("request", r => { if (r.url().includes("/v1/weekly-move")) calls.push(r.url()); });
    await page.route("https://maps.google.com/**", route => route.abort());
    await page.addInitScript(() => {
      window.MediaRecorder = undefined;
      window.SpeechRecognition = class {
        start() {
          this.onstart();
          this.onresult({ results: [{ isFinal: true, 0: { transcript: "Don't promote coffee. I have more bread left today." } }] });
          this.onend();
        }
        stop() {}
        abort() {}
      };
    });
    await page.goto(url);
    const input = page.locator(".ha-input");
    await input.fill("Masala & Co. Café, Indiranagar");
    await input.press("Enter");
    const product = page.locator("#move-answer em");
    await product.waitFor({timeout: 10000});
    assert.equal(await product.innerText(), "filter coffee");
    const stats = await page.locator(".move-stats").innerText();
    const cache = () => page.evaluate(() => localStorage.getItem("scout.shopMemory.v1"));
    const original = await cache();
    assert.ok(original);
    await page.getByRole("button", {name: "Change product"}).click();
    const form = page.locator(".move-correction");
    await form.locator("input").fill("Don't promote coffee");
    await form.getByText("Use this").click();
    await form.getByRole("alert").waitFor();
    assert.equal(await product.innerText(), "filter coffee");
    await form.getByRole("button", {name: "Answer by voice"}).click();
    await form.locator(".move-draft").waitFor({ timeout: 5000 });
    assert.equal(await product.innerText(), "bread");
    assert.match(await form.locator(".move-draft").innerText(), /bread/);
    assert.equal(await page.locator(".move-stats").innerText(), stats);
    assert.equal(await cache(), original);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    await page.locator(".move-card").first().evaluate(el => el.scrollIntoView({block: "start"}));
    if (process.env.EVIDENCE_DIR) await page.screenshot({path: process.env.EVIDENCE_DIR + "/changed" + width + "replay.png"});
    await form.getByText("Undo").click();
    assert.equal(await product.innerText(), "filter coffee");
    assert.equal(calls.length, 1);
    assert.deepEqual(errors, []);
    console.log(width, "rejection, synthetic voice correction, stable evidence, undo, one search");
    await page.close();
  }
} finally {
  await browser.close();
}
