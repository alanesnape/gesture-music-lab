// Optional browser integration check. Requires Playwright and a local Chrome.
// Run from the checkout with: node tests/stage-browser.mjs
// Add STAGE_CHECK_TRACKER=1 to load the online model without requesting a camera.
import { chromium } from "playwright";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import assert from "node:assert/strict";

const base = new URL("../", import.meta.url);
const fixture = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<link rel="stylesheet" href="/assets/lab/stage.css"><title>Stage check</title>
<style>body{margin:4vw auto;width:92%;max-width:1060px}</style>
<main></main><script type="module">
import { mountStage } from '/assets/lab/stage.js'
import { arrange } from '/assets/lab/arrange.js'
import { templates } from '/assets/lab/catalog.js'
window.mount = (free = false) => {
  const arrangement = free ? null : arrange(templates[0], { shift: 1 })
  window.dispose = mountStage(document.querySelector("main"), arrangement, { tone: 'guitar' })
}
mount();dispose();mount()
</script></html>`;
const mime = { js: "text/javascript", css: "text/css", svg: "image/svg+xml" };
const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://127.0.0.1");
    if (url.pathname === "/") { res.setHeader("Content-Type", "text/html"); return res.end(fixture); }
    if (!url.pathname.startsWith("/assets/") || url.pathname.includes("%")) throw Error();
    const file = new URL("." + url.pathname, base);
    res.setHeader("Content-Type", mime[url.pathname.split(".").at(-1)] || "text/plain");
    res.end(await readFile(fileURLToPath(file)));
  } catch { res.writeHead(404); res.end(); }
});
await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
let browser;
try {
  browser = await chromium.launch({channel:"chrome"});
  const context = await browser.newContext({viewport:{width:1280,height:960},permissions:[]});
  const page = await context.newPage();
  // Analyse a parallel tap on the real limiter, without replacing its output.
  await page.addInitScript(() => {
    const createShaper = AudioContext.prototype.createWaveShaper;
    AudioContext.prototype.createWaveShaper = function () {
      const shaper = createShaper.call(this);
      const tap = this.createAnalyser();
      shaper.connect(tap);
      window.peak = () => {
        const samples = new Float32Array(tap.fftSize);
        tap.getFloatTimeDomainData(samples);
        return samples.reduce((peak, x) => Math.max(peak, Math.abs(x)), 0);
      };
      window.audioState = () => tap.context.state;
      return shaper;
    };
  });
  const errors = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto(`http://127.0.0.1:${server.address().port}`);
  await page.waitForSelector("#instrument:not([inert])");
  const snap = async name => {
    if (process.env.STAGE_PROOF) await page.screenshot({path: process.env.STAGE_PROOF + "/" + name + ".png", fullPage:true});
  };
  await page.evaluate(() => document.fonts.ready);
  await snap("stage-desktop");
  assert.equal(await page.locator("#gsGoal").textContent(), "D♭");
  assert.equal(await page.locator("#gsPads button").count(), 11);
  const pad = page.locator("#gsPads button").nth(1);
  await pad.click();
  await page.waitForSelector('[aria-pressed="true"].gs-hearing');
  await page.waitForFunction(() => window.peak() > 0.001, undefined, {timeout:1300});
  console.log("Measured limiter peak:", await page.evaluate(() => window.peak()));
  assert.equal(await page.locator("#chordDisplay").textContent(), "G♭m (i)");
  assert.equal(await page.locator("#pitchDisplay").textContent(), "G♭3 · D♭4 · G♭4 · B♭♭4");
  assert.equal(await page.locator("#gsGoal").textContent(), "D♭");
  await page.waitForSelector(".gs-hearing", {state:"detached"});
  await page.waitForFunction(() => window.peak() < 0.00001, undefined, {timeout:1500});
  assert.equal(await page.locator("#chordDisplay").textContent(), "—");
  await page.locator("#toneSelect").selectOption("warmSynth");
  await pad.click();
  await page.waitForSelector(".gs-hearing");
  assert.match(await page.locator("#pitchDisplay").textContent(), /^G♭4/);
  await page.locator('[data-mode="camera"]').click();
  assert.equal(await page.locator("#displaySelect").inputValue(), "camera");
  await page.locator("#fullscreenToggle").click();
  await page.waitForSelector(".is-performing");
  await page.locator("#fullscreenToggle").click();
  await page.waitForSelector(".is-performing",{state:"detached"});
  await page.evaluate(() => { window.dispose(); window.mount(true); });
  await page.waitForSelector("#instrument:not([inert])");
  assert.equal(await page.locator("#stage").getAttribute("data-audio"), "off");
  await page.waitForFunction(() => window.audioState() === "closed");
  assert.equal(await page.locator("#gsPads button").count(), 7);
  await page.locator("#keySelect").selectOption("220");
  assert.equal(await page.locator("#gsPads button").first().textContent(), "A");
  await page.locator("#sessionToggle").click();
  await page.locator('#stage[data-camera="error"]').waitFor({timeout:5000});
  assert.match(await page.locator("#startupStatus").textContent(), /camera/i);
  await page.locator("#gsPads button").first().click();
  await page.waitForSelector(".gs-hearing");
  await page.evaluate(() => {window.dispose(); window.mount();});
  await page.waitForSelector("#instrument:not([inert])");
  await page.locator('[data-mode="starfield"]').click();
  await page.setViewportSize({width:390, height:844});
  await page.emulateMedia({colorScheme:"dark"});
  await snap("stage-mobile");
  for (const width of [320, 375, 390, 768, 1024]) {
    await page.setViewportSize({width,height:800});
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
  if (process.env.STAGE_CHECK_TRACKER === "1") {
    await page.evaluate(async () => {
      const {loadDetector} = await import("/assets/instrument.js?v=phase3");
      const tracker = await loadDetector();
      tracker.close();
    });
    console.log("Passed: MediaPipe two-hand VIDEO model initialized without a camera.");
  }
  await page.evaluate(() => window.dispose());
  assert.equal(await page.locator("#instrument").count(), 0);
  assert.deepEqual(errors, []);
  console.log("Passed: stage mounts, transposed audio, changing timbre, correct notes, preview isolation, fullscreen, camera denial, remount, responsive layout.");
} finally {
  await browser?.close();
  server.close();
}
