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
    const pending = [];
    await page.route("https://maps.google.com/**", route => route.abort());
    await page.route("**/v1/**", route => {
      const path = new URL(route.request().url()).pathname;
      if (path === "/v1/near-me") assert.equal(route.request().method(), "GET");
      else if (path !== "/v1/health") calls.push(path);
      if (path === "/v1/weekly-move/stream") {
        pending.push(route);
        return;
      }
      return route.fulfill({ status: 503, json: { error: "Offline fixture" } });
    });
    await page.goto(process.env.SCOUT_LOCAL_URL || "http://localhost:5173/");
    const field = page.locator(".ha-input");
    await field.waitFor();
    const box = await field.boundingBox();
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    assert.ok(await field.evaluate(el => el === document.activeElement));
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
    console.log(width, "short names retained, no lookup or speech calls");
    const submit = page.locator(".ha-bird");
    const progress = page.locator(".think");
    const begin = async () => {
      const request = page.waitForRequest("**/v1/weekly-move/stream");
      await submit.click();
      await request;
      await progress.waitFor();
      assert.equal(await page.locator(".think-step").count(), 0);
      assert.match(await page.locator(".journey .is-now").innerText(), /Shop search|दुकान की खोज/);
      if (width === 390) {
        const map = await page.locator(".move-stage .live-map").boundingBox();
        assert.ok(map.y + map.height <= (await progress.boundingBox()).y, "Map covers progress");
      }
      assert.ok(await submit.isDisabled());
    };
    await begin();
    await field.fill("Different Bakery, Delhi");
    assert.equal(await progress.count(), 0);
    assert.ok(await submit.isEnabled());
    await begin();
    const cancel = page.locator(".move-cancel");
    const bounds = await cancel.boundingBox();
    assert.ok(bounds.y > 70 && bounds.y + bounds.height < height);
    await cancel.click();
    assert.equal(await progress.count(), 0);
    assert.equal(await field.inputValue(), "Different Bakery, Delhi");
    assert.ok(await field.evaluate(el => el === document.activeElement));
    for (const route of pending) await route.fulfill({ status: 503, json: {} });
    await page.evaluate(() => window.dispatchEvent(new Event("online")));
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(await page.locator(".move-error").count(), 0);
    assert.deepEqual(calls, Array(2).fill("/v1/weekly-move/stream"));
    assert.deepEqual(errors, []);
    console.log(width, "edit and cancel discard both obsolete responses");
    await page.close();
  }
} finally {
  await browser.close();
}
