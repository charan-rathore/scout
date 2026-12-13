import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_PATH || "playwright");
const url = process.env.SCOUT_LOCAL_URL || "http://localhost:5173";
assert.equal(new URL(url).hostname, "localhost");
const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH});
try {
  for (const width of [390, 1440]) {
    const page = await browser.newPage({viewport: {width, height: width === 390 ? 844 : 900}, reducedMotion: "reduce"});
    const pending = [], errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.route("**/v1/**", route => {
      if (route.request().url().endsWith("/weekly-move/stream")) {
        pending.push(route);
        return;
      }
      return route.fulfill({status: 503, json: {}});
    });
    await page.goto(url);
    const input = page.locator(".ha-input");
    const example = page.locator(".shop-example");
    const first = await example.innerText();
    await page.locator(".ha-next").click();
    assert.notEqual(first, await example.innerText());
    assert.equal(pending.length, 0);
    await input.fill("Ajanta");
    const suggestion = page.locator(".ha-options button").first();
    await suggestion.waitFor({timeout: 3000});
    const shop = await suggestion.innerText();
    await input.press("ArrowDown");
    assert(await suggestion.evaluate(el => el === document.activeElement));
    await page.keyboard.press("Escape");
    assert(await input.evaluate(el => el === document.activeElement));
    assert.equal(await input.inputValue(), "Ajanta");
    await input.fill("Ajant");
    await suggestion.click();
    await page.locator(".search-drawing").waitFor();
    assert.equal(await input.inputValue(), shop);
    await page.locator(".move-cancel").click();
    const link = "https://maps.app.goo.gl/ExampleNotALiveLink";
    await input.fill(link);
    await input.press("Enter");
    await page.locator(".search-drawing").waitFor();
    assert.equal(await page.locator(".live-map iframe").count(), 0);
    assert.equal(await page.locator(".think-q").innerText(), "Maps link");
    assert.equal(await page.locator(".search-lens").evaluate(el => getComputedStyle(el).animationName), "none");
    await page.locator(".move-cancel").click();
    assert.deepEqual(pending.map(r => r.request().postDataJSON().query), [shop, link]);
    for (const r of pending) await r.fulfill({status: 503, json: {}});
    assert.deepEqual(errors, []);
    console.log(width, "example cycling, explicit lookup, Maps link drawing and cancellation passed");
    await page.close();
  }
} finally { await browser.close(); }
