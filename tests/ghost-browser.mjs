// Start a local HTTP server in this checkout. Run with Node and Playwright:
// node tests/ghost-browser.mjs 4178
// Explicitly isolated UI fixtures do not feed fabricated tracker frames to
// the instrument, enable device permissions, play songs or create user data.
import { chromium } from "playwright";
import assert from "node:assert/strict";
const port=Number(process.argv[2]||4178);
const url = "http://127.0.0.1:" + port + "/";
const browser=await chromium.launch({channel:"chrome"});
try {
  const page=await browser.newPage({permissions:[], viewport:{width:1100,height:950}});
  const errors=[];
  page.on("pageerror", e=>errors.push(e.message));
  page.setDefaultTimeout(5000);
  await page.route(url,route=>route.fulfill({contentType:"text/html",body:`
    <!doctype html><html lang="en"><link rel="stylesheet" href="./assets/lab/stage.css">
    <meta name="viewport" content="width=device-width,initial-scale=1"><title>Ghost layer test harness</title>
    <main></main><script type="module">
    import { arrange } from "./assets/lab/arrange.js";
    import { templates } from "./assets/lab/catalog.js";
    import { mountStage } from "./assets/lab/stage.js";
    window.completions = window.audioStarts = 0;
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function(...args){ window.audioStarts++; return start.apply(this,args); };
    window.mount = i => {
      window.dispose?.();
      window.ready = false;
      window.dispose = mountStage(document.querySelector("main"),i<0?null:arrange(templates[i]),{
        rate:1.5, onComplete(){window.completions++;},
        onReady({guide,station}){
          window.guide=guide;
          window.recording=active=>{
            if(active) station.dataset.recording="true";
            else delete station.dataset.recording;
            station.dispatchEvent(new Event("recordingchange"));
          };
          window.ready = true;
        }
      });
    };
    mount(0);
    </script></html>`}));
  const el = id => page.locator("#"+id);
  await page.goto(url);
  await page.waitForFunction(()=>window.ready);
  const pixels=async()=>el("ghost-layer").evaluate(c=>{
    const values = c.getContext("2d").getImageData(0,0,c.width,c.height).data;
    let count=0;
    for(let i=3;i<values.length;i+=4) if(values[i]>0) count++;
    return count;
  });
  await page.waitForFunction(()=>document.querySelector("#ghost-layer").width>350);
  assert.ok(await pixels()>1000);
  assert.equal(await el("gsUpcoming").getAttribute("aria-label").then(t=>t.includes("Fm")),true);
  assert.equal(await page.locator('[data-guide="guided"]').isVisible(),false);
  assert.equal(await page.evaluate(()=>window.guide.setMode("guided")),false);
  await page.locator('[data-guide="free"]').click();
  assert.equal(await el("ghost-layer").isVisible(),false);
  assert.equal(await pixels(),0);
  await page.locator('[data-guide="self"]').click();
  await page.waitForFunction(()=>document.querySelector("#ghost-layer").width>350);
  assert.ok(await pixels()>1000);
  assert.equal(await page.locator(".gs-privacy").isVisible(),true);
  await page.evaluate(()=>window.recording(true));
  assert.equal(await page.locator(".gs-privacy").isVisible(),false);
  assert.match(await el("gsTitle").innerText(),/Tap chords to perform/);
  assert.match(await page.locator("#gsPads button").first().getAttribute("aria-label"),/^Play /);
  await page.evaluate(()=>window.recording(false));
  assert.equal(await page.locator(".gs-privacy").isVisible(),true);
  assert.match(await page.locator("#gsPads button").first().getAttribute("aria-label"),/^Preview /);
  // Simulate geometry on the presentation layer alone. The practice cursor is
  // private to the real instrument and must not advance on these DOM events.
  await page.evaluate(()=>{document.querySelector("#stage").dataset.camera="live";});
  await page.evaluate(()=>{
    const left=Array.from({length:21},()=>({x:.68,y:.5}));
    left[0].y=.7;left[4].x=.61;left[5].x=.64;left[17].x=.72;
    for(const i of [8,12,16,20]) left[i].y=.29;
    const show=(hand)=>document.dispatchEvent(new CustomEvent("gesturelab:hands",{detail:{
      left:hand,right:null,played:null,now:performance.now()
    }}));
    show(left);
    window.loseTracking=()=>show(null);
  });
  assert.equal(await el("gsLeftTip").innerText(),"Shape ready");
  assert.equal(await el("gsRightTip").innerText(),"Show your palm");
  await page.evaluate(()=>window.loseTracking());
  assert.equal(await el("gsLeftTip").innerText(),"Show your palm");
  assert.equal(await el("gsGoal").textContent(),"C");
  await page.evaluate(()=>{document.querySelector("#stage").dataset.camera="off";window.mount(5);});
  await page.waitForFunction(()=>window.ready);
  await page.locator('[data-guide="guided"]').click();
  await el("gsClock").click();
  await page.waitForFunction(()=>document.querySelector("#gsGoal").textContent==="G7");
  await el("gsClock").click();
  const paused = await el("gsTime").evaluate(el=>el.value);
  await page.waitForTimeout(980);
  assert.equal(await el("gsTime").evaluate(el=>el.value),paused);
  assert.equal(await el("gsClock").innerText(),"Resume guide");
  await el("gsClock").click();
  await page.waitForFunction(()=>document.querySelector("#gsClock").textContent==="Replay",null,{timeout:9500});
  assert.match(await el("gsInstruction").innerText(),/0 of 8 gesture chords matched/);
  assert.equal(await page.evaluate(()=>window.completions),0);
  assert.equal(await page.evaluate(()=>window.audioStarts),0);
  await el("gsClock").click();
  assert.equal(await el("gsGoal").textContent(),"Dm7");
  await page.locator('[data-guide="free"]').click();
  assert.equal(await page.evaluate(()=>window.guide.running),false);
  await page.locator('[data-guide="self"]').click();
  for (const width of [320,375,390,610,650,870,1350]) {
    await page.setViewportSize({width,height:860});
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth));
    for (const button of await page.locator("#gsMode button").all()) {
      const box=await button.boundingBox();
      assert.ok(box.width>=44 && box.height>=44);
    }
  }
  // A guided session must not hide the reused stage on an untimed template.
  await page.locator('[data-guide="guided"]').click();
  await page.evaluate(()=>window.mount(0));
  await page.waitForFunction(()=>window.ready);
  assert.equal(await el("stage").isVisible(),true);
  assert.equal(await page.locator('[data-guide="guided"]').isVisible(),false);
  assert.equal(await page.evaluate(()=>window.guide.mode),"self");
  await page.evaluate(()=>window.mount(-1));
  await page.waitForFunction(()=>window.ready);
  assert.equal(await el("gsMode").isVisible(),false);
  assert.equal(await el("ghost-layer").isVisible(),false);
  assert.equal(await page.evaluate(()=>window.guide.setMode("self")),false);
  await page.evaluate(()=>window.dispose());
  assert.equal(await el("instrument").count(),0);
  assert.deepEqual(errors,[]);
  console.log("PASS: ghost canvas, side-specific feedback, no stale matches, 7 widths, recording labels and cleanup.");
  console.log("PASS: no guide for preview timing. Authored clock paused, resumed and replayed without audio, false completion or phantom matches.");
} finally { await browser.close(); }
