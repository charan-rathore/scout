// Synthetic Web Audio, no physical microphone or provider calls. See hero-check.mjs for setup.
import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_PATH || "playwright");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: width === 390 ? "reduce" : "no-preference" });
    const errors = [], lookups = [];
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/v1/**", route => {
      if (route.request().url().includes("/weekly-move")) lookups.push(route.request().url());
      return route.fulfill({ status: 503, json: {} });
    });
    await page.addInitScript(() => {
      window.SpeechSynthesisUtterance = undefined;
      window.SpeechRecognition = window.webkitSpeechRecognition = undefined;
      navigator.mediaDevices.getUserMedia = () => new Promise((resolve, reject) => {
        window.deny = () => reject(new DOMException("Denied", "NotAllowedError"));
        window.allow = async () => {
          const ctx = new AudioContext();
          await ctx.resume();
          const source = ctx.createOscillator();
          const output = ctx.createMediaStreamDestination();
          source.connect(output);
          window.tone = () => source.start();
          window.track = output.stream.getAudioTracks()[0];
          resolve(output.stream);
        };
      });
    });
    await page.goto(process.env.SCOUT_LOCAL_URL || "http://localhost:5173/");
    const bird = page.locator(".ha-bird");
    await bird.click();
    await page.waitForFunction(() => !!window.deny);
    const label = await page.locator(".ha-live").innerText();
    console.log(width, "permission unresolved", label);
    if (process.env.EVIDENCE_DIR) await page.screenshot({ path: process.env.EVIDENCE_DIR + "/" + width + "permission.png" });
    assert.match(label, /microphone/i);
    await page.evaluate(() => { window.deny(); delete window.allow; });
    await page.locator(".hero-ask.is-idle .ha-line").waitFor({ timeout: 3000 });
    assert.equal(await page.locator(".ha-live").count(), 0);
    await bird.click();
    await page.waitForFunction(() => !!window.allow);
    await page.evaluate(() => window.allow());
    await page.getByText("Listening…", {exact: true}).first().waitFor({ timeout: 3000 });
    const transform = () => document.querySelector('.ha-bird .bird-head')?.getAttribute("transform");
    const idle = await page.evaluate(transform);
    await page.evaluate(() => window.tone());
    await page.waitForTimeout(300);
    if (width === 390) assert.equal(await page.evaluate(transform), idle);
    else assert.notEqual(await page.evaluate(transform), idle);
    const start = Date.now();
    if (width === 390) await bird.click();
    else await page.keyboard.press("Escape");
    await page.waitForFunction(() => window.track.readyState === "ended", null, { timeout: 3000 });
    console.log(width, "synthetic stop to track release, including Playwright", Date.now() - start, "ms");
    assert.equal(await page.locator(".ha-live").count(), 0);
    await page.evaluate(() => { delete window.allow; });
    await bird.click();
    await page.waitForFunction(() => !!window.allow);
    await page.locator(".ha-input").fill("Different Shop, Delhi");
    await page.evaluate(() => window.allow());
    await page.waitForFunction(() => window.track.readyState === "ended", null, { timeout: 3000 });
    assert.equal(await page.locator(".ha-input").inputValue(), "Different Shop, Delhi");
    assert.deepEqual(lookups, []);
    assert.deepEqual(errors, []);
    await page.close();
  }
} finally {
  await browser.close();
}
