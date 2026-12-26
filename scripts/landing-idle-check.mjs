// Local clock-controlled regression. No provider access.
import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_PATH || "playwright");
const url = process.env.SCOUT_LOCAL_URL || "http://localhost:5173";
assert.equal(new URL(url).hostname, "localhost");
const b = await chromium.launch({executablePath: process.env.CHROMIUM_PATH});
try {
  for (const width of [390, 1440]) {
    const p = await b.newPage({viewport: {width, height: width === 390 ? 844 : 900}, reducedMotion: "reduce"});
    await p.route("**/v1/**", r => r.fulfill({status: 503, json: {}}));
    await p.clock.install();
    await p.goto(url);
    await p.locator("#impact").waitFor();
    await p.evaluate(() => document.fonts.ready);
    // a visitor who has scrolled on to the shop examples is never pulled back or talked over
    await p.locator("#impact").evaluate(e => window.scrollTo({top:e.getBoundingClientRect().top + scrollY - 108, behavior:"instant"}));
    const before = await p.evaluate(() => scrollY);
    await p.clock.fastForward(21_000);
    await p.clock.fastForward(500);
    assert.equal(await p.locator(".coach").count(), 0);
    assert.equal(await p.evaluate(() => scrollY), before);
    if (process.env.EVIDENCE_DIR) await p.screenshot({path: process.env.EVIDENCE_DIR + "/sc14afterIdle" + width + ".png"});
    console.log(width, "the page stays where the reader left it after 21 seconds");
    await p.close();
  }
} finally { await b.close(); }
