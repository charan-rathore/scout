// Same Playwright setup as hero-check.mjs. All GPS positions, listings and API replies are synthetic.
import assert from "node:assert/strict";
const { chromium } = await import(process.env.PLAYWRIGHT_PATH || "playwright");
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const width of [390, 1440]) {
    for (const mode of ["approximate", "denied", "precise"]) {
      const page = await browser.newPage({ viewport: { width, height: width === 390 ? 844 : 900 }, reducedMotion: "reduce" });
      let calls = 0;
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      await page.addInitScript(mode => {
        window.fixes = 0;
        navigator.geolocation.getCurrentPosition = (ok, fail) => {
          window.fixes++;
          if (mode === "denied") fail({ code: 1, PERMISSION_DENIED: 1 });
          else ok({ coords: { latitude: 28.367, longitude: 79.43, accuracy: mode === "precise" ? 12 : 2100 } });
        };
      }, mode);
      await page.route("https://maps.google.com/**", r => r.abort());
      await page.route("**/v1/**", route => {
        if (route.request().url().endsWith("/shops-here")) {
          calls++;
          return route.fulfill({ json: { lat: 28.367, lng: 79.43, area: "Civil Lines", sources: ["OpenStreetMap"], shops: [
            { title: "Sample Bakery", lat: 28.3671, lng: 79.43, distanceM: 11, source: "OpenStreetMap" },
          ] } });
        }
        return route.fulfill({ status: 400, json: { error: { code: "validation_failed", message: "Add an area" } } });
      });
      await page.goto(process.env.SCOUT_LOCAL_URL || "http://localhost:5173/");
      const field = page.locator(".ha-input");
      await field.fill("Sample Bakery");
      await field.press("Enter");
      await page.locator(".ha-here").waitFor();
      assert.equal(await page.evaluate(() => window.fixes), 0);
      await page.locator(".ha-here").click();
      await page.locator(".here-msg, .here-body").waitFor({ timeout: 5000 });
      await page.locator(".here").evaluate(el => el.scrollIntoView({block: "center"}));
      if (process.env.EVIDENCE_DIR && mode === "approximate") await page.screenshot({path: process.env.EVIDENCE_DIR + "/" + width + "location.png"});
      console.log(width, mode, calls);
      assert.equal(calls, mode === "precise" ? 1 : 0);
      assert.deepEqual(await page.locator(".market-lane text").allTextContents(), mode === "precise" ? ["Civil Lines"] : []);
      if (mode === "precise") {
        assert.equal(await page.locator(".here-src").innerText(), "OpenStreetMap");
        await page.locator(".here-none").click();
      } else await page.locator(".here-msg button").click();
      assert.match(await field.inputValue(), /^Sample Bakery/);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), width);
      assert.deepEqual(errors, []);
      await page.close();
    }
  }
} finally {
  await browser.close();
}
