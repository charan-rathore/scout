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
    await p.locator(".who-shift").waitFor();
    await p.evaluate(() => document.fonts.ready);
    await p.locator(".who-shift").evaluate(e => window.scrollTo({top:e.getBoundingClientRect().top + scrollY - 108, behavior:"instant"}));
    await p.locator(".shift-rewind button").click();
    await p.clock.fastForward(21_000);
    await p.clock.fastForward(500);
    assert.equal(await p.locator(".coach").count(), 0);
    assert(await p.locator(".shift-rewind button").evaluate(e => {
      const r = e.getBoundingClientRect();
      return r.top > 80 && r.bottom <= innerHeight;
    }));
    if (process.env.EVIDENCE_DIR) await p.screenshot({path: process.env.EVIDENCE_DIR + "/sc14afterIdle" + width + ".png"});
    console.log(width, "Rewind remains visible after 21 seconds");
    await p.close();
  }
} finally { await b.close(); }
