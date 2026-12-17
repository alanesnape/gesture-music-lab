import assert from "node:assert/strict";
import {run} from "./browser.mjs";

// Observe Web Audio after its final gain and limiting. Keep real synthesis,
// scheduling, permissions and browser APIs in place throughout the test.
function observeAudio() {
  const probe = window.probe = {starts:0, devices:0};
  const connect = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function(target, ...rest) {
    const result = connect.call(this, target, ...rest);
    if (target instanceof AudioDestinationNode) {
      probe.tap = this.context.createAnalyser();
      connect.call(this, probe.tap);
    }
    return result;
  };
  const start = OscillatorNode.prototype.start;
  OscillatorNode.prototype.start = function(...args) {
    start.apply(this, args);
    probe.starts++;
  };
  const acquire = MediaDevices.prototype.getUserMedia;
  MediaDevices.prototype.getUserMedia = function(...args) {
    probe.devices++;
    return acquire.apply(this, args);
  };
}

async function audition(page, activate, selector) {
  const before = await page.evaluate(() => probe.starts);
  await activate(selector);
  await page.waitForFunction(previous => {
    if (probe.starts <= previous || probe.tap?.context.state !== "running") return false;
    const samples = new Float32Array(probe.tap.fftSize);
    probe.tap.getFloatTimeDomainData(samples);
    return samples.some(value => Math.abs(value) > .001);
  }, before);
}

async function route(page, view) {
  await page.locator('body[data-page="' + view + '"] #content').waitFor();
  const widths = await page.evaluate(() => ({
    screen:innerWidth, document:document.documentElement.scrollWidth,
    right:document.querySelector("#content").getBoundingClientRect().left + document.querySelector("#content").scrollWidth,
  }));
  assert.ok(widths.document <= widths.screen + 1 && widths.right <= widths.screen + 1,
    view + " overflow " + JSON.stringify(widths));
}

async function journey(page, mobile) {
  const $ = selector => page.locator(selector);
  const click = selector => mobile ? $(selector).tap() : $(selector).click();
  const nav = async name => {
    await click('nav a[href="#' + name + '"]');
    await route(page, name);
  };
  const choose = (selector, value) => $(selector).selectOption(value);
  const heading = () => $("#content h1").textContent();
  const preview = selector => audition(page, click, selector);
  const silent = () => page.waitForFunction(() => probe.tap?.context.state === "closed");
  const unchangedPermissions = async () => assert.equal(await page.evaluate(() => probe.devices), 0);

  assert.equal(await heading(), "Blue Hour");
  assert.equal(await $(".kicker").innerText(), "Your first song");
  assert.equal(await page.evaluate(() => probe.starts), 0);
  await preview("[data-warmup='1']");
  assert.equal(await $("[data-warmup='1']").getAttribute("aria-pressed"), "true");
  await preview("[data-preview='blue-hour']");
  assert.equal(await $(".play-strip b").innerText(), "D");
  await nav("explore");
  await silent();
  assert.equal(await $("#results article").count(), 8);
  await click("[data-layout=list]");
  await choose("#level", "Intermediate");
  await choose("#style", "Jazz");
  await $("#search").fill("coffee");
  assert.equal(await $("#results .track").count(), 1);
  await click("[data-bookmark='sunday-coffee']");
  await preview("[data-preview='sunday-coffee']");
  await click(".track-title");
  await route(page, "edit");
  await silent();
  assert.equal(await heading(), "Sunday Coffee");
  await click(".back a");
  await route(page,"explore");
  assert.equal(await $("#search").inputValue(), "coffee");
  assert.equal(await $("#level").inputValue(), "Intermediate");
  assert.equal(await $("#style").inputValue(), "Jazz");
  assert.equal(await $(".track .save").getAttribute("aria-pressed"), "true");
  await click(".track-title");
  await route(page, "edit");
  await preview("[data-step-index='0']");
  assert.equal(await $("#pose strong").innerText(), "Dm7");
  await click("[data-shift='1']");
  assert.equal(await $("#pose strong").innerText(), "E♭m7");
  await click("#simplify");
  assert.equal(await $("#pose strong").innerText(), "E♭m");
  await choose("#tone","brightSynth");
  await choose("#octave","1");
  await choose("#rate","1.25");
  await preview("[data-preview=editor]");
  await click("[data-edit-preset=cinema]");
  await silent();
  await preview("[data-audition='0']");
  await preview("[data-audition='1']");
  await click("dialog .actions [data-action=close]");
  await silent();
  assert.equal(await $("#tone").inputValue(),"brightSynth");
  await click("[data-action=save]");
  await $("#name").fill("Coffee, upstairs");
  await click("#name-form button.primary");
  await nav("studio");
  assert.equal(await $("[data-open]").count(), 1);
  await click(".profile-launch[href='#profile']");
  await route(page, "profile");
  const preferences = {low:"48",high:"72",style:"Cinematic",tone:"cello",octave:"-1",gesture:"fixed-right",rate:"0.75"};
  for (const [key,value] of Object.entries(preferences)) await choose("#mp-"+key,value);
  await preview("[data-tone-note=low]");
  await click("#save-profile");
  await $("#delete-profile").waitFor();
  await unchangedPermissions();
  await page.reload();
  await route(page, "profile");
  for (const [key,value] of Object.entries(preferences)) assert.equal(await $("#mp-"+key).inputValue(),value);
  await nav("studio");
  await click("[data-open]");
  await route(page, "edit");
  assert.equal(await $("#tone").inputValue(),"brightSynth");
  assert.equal(await $("#rate").inputValue(),"1.25");
  assert.equal(await $("#simplify").isChecked(), true);
  await click("[data-edit-preset=profile]");
  assert.match(await $(".variant").last().innerText(), /Deep Cello/);
  await click("#apply-change");
  assert.equal(await $("#tone").inputValue(), "cello");
  assert.equal(await $("#rate").inputValue(),"0.75");
  assert.equal(await $("#octave").inputValue(),"-1");
  await click("#changes-history");
  await $("[data-restore]").filter({hasText:"Bright Synth"}).first().click();
  await click("#apply-change");
  assert.equal(await $("#tone").inputValue(),"brightSynth");
  await nav("studio");
  assert.equal(await $("[data-open]").count(), 2);
  assert.equal(await $("[data-open]").filter({hasText:"Coffee, upstairs"}).count(), 1);
  await nav("explore");
  assert.equal(await $("#results .track-title").count(),8);
  assert.equal(await $("#results .track-title h3").first().innerText(), "After Rain");
  await click(".track-title[href='#edit/sunday-coffee']");
  await route(page,"edit");
  await click(".edit-actions .primary");
  await route(page,"perform");
  assert.equal(await $("#toneSelect").inputValue(),"brightSynth");
  await nav("home");
  await unchangedPermissions();
  await page.reload();
  await route(page, "home");
  assert.equal(await heading(),"Sunday Coffee");
  assert.equal(await $(".kicker").innerText(),"Last played");
  assert.match(await $(".credits").innerText(), /Bright Synth/);
  assert.equal(await $(".warm-note strong").first().innerText(),"E♭m");
  await preview("[data-preview=resume]");
  await nav("create");
  await silent();
  await choose("#pad-tone","retroSynth");
  await $("#progression").pressSequentially("C Am");
  await $("#progression").press("Enter");
  await $("#progression").pressSequentially("F Hm");
  await click("#arrange-draft");
  assert.match(await $("#chords .error").innerText(), /Phrase 2, chord 2 .*Hm/);
  await $("#progression").press("End");
  await $("#progression").press("Backspace");
  await $("#progression").press("Backspace");
  await preview("[data-add-chord=G7]");
  await click("#undo-chord");
  await preview("[data-add-chord=G7]");
  await preview("[data-draft-play]");
  const draft = "C Am\nF G7";
  assert.equal(await $("#progression").inputValue(),draft);
  await unchangedPermissions();
  await page.reload();
  await route(page,"create");
  assert.equal(await $("#progression").inputValue(),draft);
  assert.equal(await $("#pad-tone").inputValue(),"retroSynth");
  await click("#arrange-draft");
  await route(page,"edit");
  assert.equal(await $(".phrase").count(),2);
  assert.equal(await $("#tone").inputValue(),"retroSynth");
  assert.match(await $(".source").innerText(), /own pace/);
  await click(".edit-actions .primary");
  await route(page,"perform");
  assert.equal(await $("#toneSelect").inputValue(),"retroSynth");
  await nav("create");
  await click(".free-strip");
  await route(page,"free");
  assert.equal(await heading(),"Free Play");
  await $("#keySelect").waitFor();
  await nav("home");
  assert.equal(await heading(),"My chords");
  await unchangedPermissions();
}

await run(async ({browser,baseURL}) => {
  const layouts = [
    [1440,900,"light"], [1280,800,"dark"], [390,844,"light"], [375,812,"dark"],
  ];
  for (const [width,height,colorScheme] of layouts) {
    const mobile = width < 600;
    const context = await browser.newContext({
      viewport:{width,height}, isMobile:mobile, hasTouch:mobile,
      colorScheme, reducedMotion:"reduce", serviceWorkers:"block",
    });
    await context.route("**/*", route => route.request().url().startsWith(baseURL) ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("response", response => {
      if (response.status() >= 400) errors.push(response.status()+" "+response.url());
    });
    await page.addInitScript(observeAudio);
    await page.goto(baseURL);
    await route(page,"home");
    assert.equal(await page.evaluate(() => innerWidth),width);
    assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme),colorScheme);
    if (width === 1440 || width === 375) await journey(page, mobile);
    else {
      for (const target of ["explore","edit/night-drive","perform/night-drive","studio","profile","create","free"]) {
        await page.goto(baseURL + "#" + target);
        await route(page,target.split("/")[0]);
      }
      assert.equal(await page.evaluate(() => probe.devices),0);
    }
    assert.deepEqual(errors, []);
    await context.close();
    console.log("Product checks passed", width, height, colorScheme);
  }
});
