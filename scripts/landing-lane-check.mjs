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
    if (width === 390 || width === 1440) {
      // the placeholder types a shop name by itself, only when motion is welcome, and never fills the field
      assert.equal(await page.locator(".ha-input").getAttribute("placeholder"), "Or type shop name and area");
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.waitForFunction(() => document.querySelector(".ha-input").placeholder !== "Or type shop name and area", null, {timeout: 7000});
      assert.equal(await page.locator(".ha-input").inputValue(), "");
      await page.emulateMedia({ reducedMotion: "reduce" });
    }
    if (width <= 860) {
      const trigger = page.locator(".nav-browse");
      await trigger.click();
      await page.locator("#shop-sections").waitFor();
      await page.keyboard.press("Escape");
      assert(await trigger.evaluate(el => el === document.activeElement));
      assert.equal(await trigger.getAttribute("aria-expanded"), "false");
    }
    // phones keep the longer explanations folded; wider screens show the four steps and have no folds
    const phone = width <= 760;
    assert.equal(await page.locator(".fold-head[aria-expanded=false]").count(), phone ? 2 : 0);
    assert.equal(await page.locator(".market-lane, .faq, .fold-body").count(), 0);
    assert.equal(await page.locator("#main a.inside-link[href='/how']").count(), phone ? 1 : 0);
    if (phone) {
      await page.locator("#why .fold-head").click();
      const rewind = page.locator(".shift-rewind button");
      await rewind.click();
      assert.match(await page.locator(".shift-rewind").innerText(), /Original scope restored/);
      await rewind.click();
      assert.match(await page.locator(".shift-rewind").innerText(), /customer question stayed/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      await page.locator("#why .fold-head").click();
    }
    if (width <= 860) await page.locator(".nav-browse").click();
    await page.locator('#shop-sections a[href="#story"]').click();
    if (phone) { // one folded line that a #story link opens
      await page.locator("#story-body").waitFor({timeout: 3000});
      await page.locator("#story .fold-head").click();
      assert.equal(await page.locator(".fold-body").count(), 0);
    } else await page.waitForFunction(() => Math.abs(document.getElementById("story").getBoundingClientRect().top - 94) < 4);
    assert.deepEqual(await page.locator(".how-steps h3").allInnerTexts(), phone ? [] : ["Say it", "Scout checks", "Change your mind", "Get the reel"]);
    const links = page.locator(".say a");
    assert.equal(await links.count(), 3);
    await links.first().focus();
    for (const link of await links.all()) {
      assert(await link.evaluate(a => {
        const r = a.getBoundingClientRect();
        return a === document.activeElement && r.left >= 0 && r.right <= innerWidth && r.height >= 44 && a.href.includes("/app/sign-in?q=");
      }), await link.innerText());
      await page.keyboard.press("Tab");
    }
    assert.equal(await page.locator(".who-card:visible").count(), 3);
    if (phone) { // a swipe row: the next shop peeks in, the page itself does not scroll sideways
      const row = page.locator(".who ul");
      assert(await row.evaluate(el => el.scrollWidth > el.clientWidth && el.children[1].getBoundingClientRect().left < innerWidth));
      await row.focus();
      await page.keyboard.press("ArrowRight");
      await page.waitForFunction(() => document.querySelector(".who ul").scrollLeft > 0);
    }
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
    assert.deepEqual(errors, []);
    console.log(width, "questions, cases, street coverage, overflow and page errors passed");
    await page.close();
  }
} finally { await browser.close(); }
