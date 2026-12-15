// Opt-in model integration. No physical device is opened and no photo is committed.
// See docs/PHASE-2.md for the upstream fixture. The app loads its real MediaPipe model.
import { chromium } from "playwright";
import { readFile } from "node:fs/promises";
import { createHash } from "node:crypto";
import assert from "node:assert/strict";

const port = Number(process.argv[2] || 4178);
assert(process.env.HAND_TEST_IMAGE, "Set HAND_TEST_IMAGE to MediaPipe's pointing_up.jpg");
const file = await readFile(process.env.HAND_TEST_IMAGE);
assert.equal(createHash("sha256").update(file).digest("hex"),
  "ecf8ca2611d08fa25948a4fc10710af9120e88243a54da6356bacea17ff3e36e");
const browser = await chromium.launch({channel:"chrome"});
try {
  const page = await browser.newPage({permissions:[], viewport:{width:1400,height:1080}});
  const errors = [];
  page.on("pageerror",e => errors.push(e.message));
  await page.addInitScript(jpg => {
    const image = new Image();
    image.src = "data:image/jpeg;base64," + jpg;
    window.rotateWrist = false;
    window.oscillators = window.minorFrames = window.majorFrames = 0;
    const start = OscillatorNode.prototype.start;
    OscillatorNode.prototype.start = function(...args) {
      window.oscillators++;
      return start.apply(this,args);
    };
    Object.defineProperty(navigator.mediaDevices,"getUserMedia",{value: async constraints => {
      if (!constraints.video || constraints.audio) throw Error("Only a test video input is allowed.");
      await image.decode();
      const c = document.createElement("canvas");
      c.width=840; c.height=480;
      const ctx = c.getContext("2d");
      function draw() {
        ctx.fillStyle="#aaa"; ctx.fillRect(0,0,c.width,c.height);
        for(let i=0;i<2;i++) {
          ctx.save(); ctx.translate(210+420*i,240);
          ctx.rotate(i===1 && window.rotateWrist ? -.33 : 0);
          ctx.scale(i===0 ? 1 : -1,1);
          ctx.drawImage(image,-210,-220,420,440);
          ctx.restore();
        }
        requestAnimationFrame(draw);
      }
      draw();
      return c.captureStream(24);
    }});
    document.addEventListener("gesturelab:hands",({detail:{left,right,played}})=>{
      if (!left || !right || !played?.frequencies?.length || played.degree!==1) return;
      if (played.major) window.majorFrames++;
      else window.minorFrames++;
    });
  },file.toString("base64"));
  await page.goto("http://127.0.0.1:"+port+"/#perform/blue-hour");
  await page.locator("#rec-format").selectOption("camera");
  await page.locator("#sessionToggle").click();
  await page.waitForSelector('#stage[data-tracking-ready="true"]',{timeout:60000});
  await page.waitForFunction(()=>window.minorFrames>5 && window.oscillators>0);
  assert.match(await page.locator("#chordDisplay").textContent(),/^Dm /);
  assert.equal(await page.locator("#gsGoal").textContent(),"D");
  await page.locator("#rec-toggle").click();
  await page.locator('#instrument[data-recording="true"]').waitFor();
  await page.waitForTimeout(550);
  assert.equal(await page.locator("#gsGoal").textContent(),"D");
  await page.evaluate(()=>{ window.rotateWrist = true; });
  await page.waitForFunction(()=>window.majorFrames>3 && document.querySelector("#gsGoal").textContent==="A");
  assert.match(await page.locator("#chordDisplay").textContent(),/^D /);
  await page.waitForTimeout(800);
  await page.locator("#rec-toggle").click();
  await page.locator("#take-save").waitFor();
  const result = await page.locator("#take-export").evaluate(async a=>{
    const ac = new AudioContext();
    const samples = await ac.decodeAudioData(await (await fetch(a.href)).arrayBuffer());
    await ac.close();
    return {duration:samples.duration, peak:samples.getChannelData(0).reduce((m,x)=>Math.max(m,Math.abs(x)),0)};
  });
  assert(result.duration>1 && result.peak>.01);
  assert.deepEqual(errors,[]);
  console.log("PASS two MediaPipe hands, sounding Dm stays on D, sounding D advances to A during camera recording.",result);
} finally { await browser.close(); }
