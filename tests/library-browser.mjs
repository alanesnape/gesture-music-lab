// Run on the real application, in an isolated guest profile. Requires Playwright
// and installed Chrome. Serve the checkout first, then pass a port or local URL:
//   python3 -m http.server 4178 --bind 127.0.0.1
//   node tests/library-browser.mjs 4178
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { text as readStream } from "node:stream/consumers";

const arg = process.argv[2] || "4178";
const url = new URL(/^\d+$/.test(arg) ? `http://127.0.0.1:${arg}/` : arg);
assert.ok(["localhost", "127.0.0.1", "[::1]"].includes(url.hostname), "Use a local test server.");
url.hash = "explore";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const context = await browser.newContext({ viewport: {width: 1420, height: 960}, permissions: [] });
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("response", response => {
    if (response.url().startsWith(url.origin + "/") && response.status() >= 400) {
      errors.push(`${response.status()} ${response.url()}`);
    }
  });
  // Observe real oscillators and a parallel tap after the limiter. The native
  // oscillator, filter, gain, limiter and connection to the speakers stay intact.
  await page.addInitScript(() => {
    const analysers = [], starts = [];
    const createWaveShaper = AudioContext.prototype.createWaveShaper;
    AudioContext.prototype.createWaveShaper = function () {
      const effect = createWaveShaper.call(this);
      const analyser = this.createAnalyser();
      effect.connect(analyser);
      analysers.push(analyser);
      return effect;
    };
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function (...args) {
      const result = start.apply(this, args);
      starts.push({hz: this.frequency.value, type: this.type, cents: this.detune.value});
      return result;
    };
    window.audioProbe = {
      starts,
      peak() {
        let peak = 0;
        for (const analyser of analysers) {
          if (analyser.context.state !== "running") continue;
          const samples = new Float32Array(analyser.fftSize);
          analyser.getFloatTimeDomainData(samples);
          for (const v of samples) peak = Math.max(peak, Math.abs(v));
        }
        return peak;
      }
    };
  });
  const find = selector => page.locator(selector);
  const mainHeading = async expected => {
    await page.getByRole("heading", {name:expected, exact:true, level:1}).waitFor();
  };
  const nav = async (id, title) => {
    await find(`nav [href="#${id}"]`).click();
    await mainHeading(title);
  };
  const silent = async () => {
    await page.waitForFunction(() => window.audioProbe.peak() < .00001, null, {timeout:2200});
  };
  async function hear(locator) {
    const before = await page.evaluate(() => window.audioProbe.starts.length);
    await locator.click();
    const result = await page.waitForFunction(n => {
      const {starts, peak} = window.audioProbe;
      const level = peak();
      return starts.length > n && level > .001 && {level, tones:starts.slice(n)};
    }, before, {timeout:2200});
    return result.jsonValue();
  }
  function close(hz, expected) {
    assert.ok(Math.abs(hz - expected) < .002, `Expected ${expected} Hz, got ${hz} Hz`);
  }
  const preview = find('[data-preview="editor"]');
  const chords = find("[data-step-index]");
  const roots = () => chords.allTextContents();
  const c5 = 440 * 2 ** (3/12);
  const db5 = c5 * 2 ** (1/12);
  await page.goto(url.href);
  await mainHeading("Explore");
  assert.ok(await find("#results .tile").count() >= 8);
  await find("#search").fill("remember GUITAR");
  assert.deepEqual(await find("#results h3").allTextContents(), ["Remember Me"]);
  await find("#search").fill("unmatched search 127");
  await find("#results .empty").waitFor();
  await find('[data-action="clear"]').click();
  await find("#style").selectOption("Ambient");
  await find("#level").selectOption("Intermediate");
  assert.deepEqual(await find("#results h3").allTextContents(), ["Tidal Glass"]);
  await find('[data-action="clear"]').click();
  await find('[data-bookmark="sunroom"]').click();
  await find('[data-bookmark="sunroom"][aria-pressed="true"]').waitFor();
  const actual = await hear(find('#feature [data-preview="remember-me"]'));
  close(actual.tones[0].hz, c5 / 2);
  await nav("create","Create");
  await silent();
  const n = await page.evaluate(() => window.audioProbe.starts.length);
  // Remain away beyond the first 1.5 s pulse. A dangling timer would retrigger.
  await page.waitForTimeout(1650);
  assert.equal(await page.evaluate(() => window.audioProbe.starts.length), n);
  console.log("PASS: search, style, level, reset, bookmark, genuine preview and cross-page silence.");
  await nav("explore", "Explore");
  await find('#feature a[href="#edit/remember-me"]').click();
  await mainHeading("Remember Me");
  assert.deepEqual(await roots(), ["C","Fm","C","B♭","E","Am","B♭","C","F","G","C"]);
  const minor = await hear(chords.nth(1));
  close(minor.tones[0].hz, 440 * 2 ** (-4/12) / 2);
  assert.equal(await find("#pose strong").textContent(), "Fm");
  assert.match(await find("#pose").textContent(), /wrist to the right/i);
  assert.match(await find("#pose .right").textContent(), /Index/);
  await silent();
  const signature = {
    guitar: ["triangle", "sine", "sawtooth"],
    cello: ["sawtooth", "triangle", "sine"],
    brightSynth: ["sawtooth"], retroSynth: ["square"], warmSynth: ["triangle"],
  };
  const peaks = {};
  for (const [tone, layers] of Object.entries(signature)) {
    await find("#tone").selectOption(tone);
    const {tones, level} = await hear(preview);
    assert.deepEqual(tones.slice(0, layers.length).map(osc => osc.type), layers);
    close(tones[0].hz, c5 * (layers.length === 3 ? .5 : 1));
    peaks[tone] = Number(level.toFixed(5));
    await preview.click();
    await silent();
  }
  console.log("PASS: matching chord, hand guidance and measured signal for all five sounds.", peaks);
  await find('[data-shift="-1"]').click();
  assert.equal((await roots())[0], "B");
  await find('[data-shift="1"]').click();
  await find('[data-shift="1"]').click();
  assert.equal(await find("output").textContent(), "+1");
  assert.equal((await roots())[0],"D♭");
  const shifted = await hear(preview);
  close(shifted.tones[0].hz, db5);
  await preview.click();
  await silent();
  await find("#rate").selectOption("1.25");
  await find("#octave").selectOption("-1");
  const lower = await hear(preview);
  close(lower.tones[0].hz, db5 / 2);
  await find('[data-step-index="1"][aria-pressed="true"]').waitFor({timeout:2500});
  assert.equal(await find("#pose strong").textContent(), "G♭m");
  await preview.click();
  await silent();
  await find('[data-action="save"]').click();
  await find("#name-form #name").fill("Remember Me · Practice in D♭");
  await find("#name-form .primary").click();
  await find("#sheet").waitFor({state:"hidden"});
  await find('a[href="#perform/remember-me"]').click();
  await find("#instrument:not([inert])").waitFor();
  assert.equal(await find("#gsGoal").textContent(), "D♭");
  assert.equal(await find("#toneSelect").inputValue(), "warmSynth");
  const pad = await hear(find("#gsPads button").first());
  close(pad.tones[0].hz, db5 / 2);
  assert.equal(await find("#gsGoal").textContent(), "D♭");
  await nav("studio","My Studio");
  await silent();
  await page.reload();
  await mainHeading("My Studio");
  console.log("PASS: semitone and octave ratios, preview traversal, performance handoff and camera-free chord.");
  await find('[data-bookmark="sunroom"][aria-pressed="true"]').waitFor();
  // Check the downloaded chord sheet as bytes. No cloud or public sharing.
  await find("[data-manage]").click();
  const [sheet] = await Promise.all([
    page.waitForEvent("download"), find('[data-action="export"]').click()
  ]);
  const exported = await readStream(await sheet.createReadStream());
  assert.match(exported, /Remember Me · Practice in D♭/);
  assert.match(exported, /D♭\s+G♭m/);
  assert.match(exported, /simplified accompaniment/i);
  await find('#sheet [data-action="close"]').first().click();
  // Reopen the saved version from the Studio UI, not an in-memory object.
  const version = find("[data-open]").filter({hasText:"Remember Me · Practice in D♭"});
  await version.click();
  await mainHeading("Remember Me");
  assert.equal(await find("output").textContent(), "+1");
  assert.equal(await find("#octave").inputValue(), "-1");
  assert.equal(await find("#rate").inputValue(), "1.25");
  assert.equal(await find("#tone").inputValue(), "warmSynth");
  close((await hear(preview)).tones[0].hz, db5 / 2);
  await nav("create", "Create");
  await silent();
  // A stale deep link must not poison the previous working arrangement.
  await page.goto(new URL("#edit/missing", page.url()).href);
  await mainHeading("Explore");
  await find('#feature a[href="#edit/remember-me"]').click();
  await mainHeading("Remember Me");
  await nav("create", "Create");
  await find("#progression").fill("H13");
  await find("#chords .primary").click();
  await find("#chords .error:not(:empty)").waitFor();
  await find("#progression").fill("Cmaj7 Am\nF G7 C");
  await find("#chords .primary").click();
  await mainHeading("My chords");
  assert.deepEqual(await roots(), ["Cmaj7", "Am", "F", "G7", "C"]);
  await find("#simplify").check();
  assert.deepEqual(await roots(), ["C", "Am", "F", "G", "C"]);
  await page.setViewportSize({width:390,height:844});
  await page.emulateMedia({colorScheme:"dark"});
  async function fitsScreen() {
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
      "Content exceeds narrow viewport at " + page.url());
  }
  await fitsScreen();
  await nav("explore", "Explore");
  await fitsScreen();
  await nav("studio", "My Studio");
  await fitsScreen();
  await nav("home", "Home");
  await fitsScreen();
  await nav("messages", "Messages");
  await fitsScreen();
  // No message is sent. Check draft retention and guest-only sharing limits.
  await find("#note").fill("Can we try this progression?");
  assert.equal(await find('#attach option[value="remember-me"]').count(), 0);
  await find("#attach").selectOption("blue-hour");
  await page.reload();
  await mainHeading("Messages");
  assert.equal(await find("#note").inputValue(), "Can we try this progression?");
  assert.equal(await find("#attach").inputValue(), "blue-hour");
  assert.match(await find("#attachment").textContent(), /D A G/);
  await find("#clear-draft").click();
  await page.reload();
  await mainHeading("Messages");
  assert.equal(await find("#note").inputValue(), "");
  assert.equal(await find("#attach").inputValue(), "");
  // Corrupt only the throwaway browser profile. Retain the real saved item,
  // but add a copy missing its key to reproduce a truncated local record.
  await page.evaluate(() => {
    const key = "gesture-music-lab.studio.v1";
    const snapshot = JSON.parse(localStorage.getItem(key));
    const broken = {...snapshot.versions[0]};
    delete broken.uid;
    snapshot.versions.push(broken);
    localStorage.setItem(key, JSON.stringify(snapshot));
  });
  await page.reload();
  await mainHeading("Messages");
  await nav("studio", "My Studio");
  assert.equal(await find("[data-manage]").count(), 1);
  assert.equal(await find('[data-open="undefined"]').count(), 0);
  await version.click();
  await mainHeading("Remember Me");
  assert.deepEqual(errors, []);
  console.log("PASS: guest version, bookmark, file export, deep-link recovery, chord validation, simplification, compact navigation, draft and damaged-record recovery.");
} finally {
  await browser.close();
}
