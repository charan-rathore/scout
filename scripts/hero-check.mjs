// Run against pnpm dev:web with Playwright installed in a separate prefix.
// PLAYWRIGHT_PATH=/path/to/node_modules/playwright/index.mjs node scripts/hero-check.mjs
import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_PATH || "playwright");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const [width, height] of [[390, 844], [1440, 900]]) {
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: "reduce" });
    const calls = [], errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.route("**/v1/**", route => {
      const path = new URL(route.request().url()).pathname;
      if (path !== "/v1/health") calls.push(path);
      return route.fulfill({ status: 503, json: { error: "Offline fixture" } });
    });
    await page.goto("http://localhost:5173/");
    const field = page.locator(".ha-input");
    await field.waitFor();
    const box = await field.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    assert.equal(await field.evaluate(el => el === document.activeElement), true);
    assert.equal(await field.inputValue(), "");
    for (const name of ["RK", "श"]) {
      await field.fill(name);
      await field.press("Enter");
      await page.locator(".hero-ask [role=alert]").waitFor({ timeout: 3000 });
      assert.equal(await field.inputValue(), name);
      assert.equal(await field.evaluate(el => el === document.activeElement), true);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      await field.fill(name + ", Bareilly");
      assert.equal(await field.getAttribute("aria-invalid"), null);
    }
    assert.deepEqual(calls, []);
    assert.deepEqual(errors, []);
    console.log(width, "short names retained, no API calls");
    await page.close();
  }
} finally {
  await browser.close();
}
