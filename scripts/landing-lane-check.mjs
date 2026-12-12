// Local Vite preview. Never send a question or request location.
import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_PATH || "playwright");
const url = process.env.SCOUT_LOCAL_URL || "http://localhost:5173";
assert.equal(new URL(url).hostname, "localhost");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const width of [320, 390, 768, 901, 1440]) {
    const page = await browser.newPage({ viewport: {width, height: width === 390 ? 844 : 900}, reducedMotion: "reduce" });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    await page.route("**/v1/**", route => route.fulfill({status: 503, json: {}}));
    await page.goto(url);
    await page.locator("#who-h").waitFor();
    await page.evaluate(() => document.fonts.ready);
    if (width <= 860) {
      const trigger = page.locator(".nav-browse");
      await trigger.click();
      await page.locator("#shop-sections").waitFor();
      await page.keyboard.press("Escape");
      assert(await trigger.evaluate(el => el === document.activeElement));
      assert.equal(await trigger.getAttribute("aria-expanded"), "false");
    }
    const rewind = page.locator(".shift-rewind button");
    await rewind.click();
    assert.match(await page.locator(".shift-rewind").innerText(), /Original scope restored/);
    await rewind.click();
    assert.match(await page.locator(".shift-rewind").innerText(), /customer question stayed/);
    assert.equal(await page.locator(".who-card").first().evaluate(el => getComputedStyle(el, "::before").content), "none");
    const links = page.locator(".say-row a");
    assert.equal(await links.count(), 7);
    await links.first().focus();
    for (const link of await links.all()) {
      assert(await link.evaluate(a => {
        const r = a.getBoundingClientRect();
        return a === document.activeElement && r.left >= 0 && r.right <= innerWidth && r.height >= 44;
      }), await link.innerText());
      await page.keyboard.press("Tab");
    }
    if (width <= 900) {
      for (const button of await page.locator(".who-select button").all()) {
        await button.focus();
        await page.keyboard.press("Enter");
        const id = await button.getAttribute("aria-controls");
        assert.equal(await button.getAttribute("aria-pressed"), "true");
        assert.equal(await page.locator(".who-card:visible").getAttribute("id"), id);
        assert(await page.locator("#"+id).evaluate(card => card.scrollWidth <= card.clientWidth));
      }
    } else assert.equal(await page.locator(".who-card:visible").count(), 3);
    assert(await page.locator(".market-lane").evaluate(el =>
      getComputedStyle(el).pointerEvents === "none" && el.getBoundingClientRect().bottom >= document.querySelector(".closing").getBoundingClientRect().bottom));
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.deepEqual(errors, []);
    console.log(width, "questions, cases, street coverage, overflow and page errors passed");
    await page.close();
  }
} finally { await browser.close(); }
