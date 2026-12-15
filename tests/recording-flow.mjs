// Launch against a local checkout. The browser has no physical input permissions.
// All recorded notes come from individually clicking the production chord pads.
import { chromium } from "playwright";
import { mkdir, stat } from "node:fs/promises";
import { join, extname } from "node:path";
import assert from "node:assert/strict";

const url = "http://127.0.0.1:"+Number(process.argv[2] || 4178)+"/";
const out = process.env.EVIDENCE_DIR;
if (out) await mkdir(out,{recursive:true});
const browser = await chromium.launch({channel:"chrome"});
try {
  const p = await browser.newPage({viewport:{width:1440,height:1060},permissions:[]});
  const errors = [];
  p.on("pageerror",e=>errors.push(e.message));
  p.setDefaultTimeout(9500);
  const q=s=>p.locator(s), tap=s=>q(s).click(), delay=t=>p.waitForTimeout(t);
  async function snap(name) {
    if (!out) return;
    await delay(220);
    await p.screenshot({path:join(out,name+".png")});
  }
  await p.addInitScript(()=>{
    window.requests=0;
    Object.defineProperty(navigator.mediaDevices,"getUserMedia",{value:async ()=>{
      window.requests++;
      throw new DOMException("No hardware for this test.","NotAllowedError");
    }});
  });
  await p.goto(url+"#perform/remember-me");
  await q("#rec-toggle").waitFor();
  assert(!await q('[data-guide="guided"]').isVisible());
  assert.equal(await q("#rec-mic").getAttribute("aria-pressed"),"false");
  await p.setViewportSize({width:390,height:844});
  await snap("05-mobile");
  await p.setViewportSize({width:1440,height:1060});
  await q("#rec-format").selectOption("camera");
  await tap("#rec-toggle");
  await q("#rec-help.rec-error").waitFor();
  assert.equal(await p.evaluate(()=>window.requests),0);
  await q("#rec-format").selectOption("audio");
  await tap("#rec-mic");
  assert.equal(await p.evaluate(()=>window.requests),0);
  await tap("#rec-toggle");
  await p.waitForFunction(()=>document.querySelector("#rec-help").textContent.includes("blocked"));
  assert.equal(await q("#rec-mic").getAttribute("aria-pressed"),"false");
  assert.equal(await p.evaluate(()=>window.requests),1);
  await p.goto(url+"#edit/blue-hour");
  await tap('[data-shift="-1"]');
  await q("#tone").selectOption("guitar");
  await tap('[href="#perform/blue-hour"]');
  await q("#rec-toggle").waitFor();
  await tap('[data-guide="guided"]');
  assert.equal(await q("#stage").getAttribute("data-mode"),"starfield");
  await snap("08-guided");
  await tap('[data-guide="self"]');
  const chords = await q("#gsPads button").allTextContents();
  assert.equal(chords.length,6);
  assert.equal(await q("#rec-format").inputValue(),"starfield");
  await tap("#rec-toggle");
  await q('#instrument[data-recording="true"]').waitFor();
  for (let i=0;i<chords.length;i++) {
    await q("#gsPads button").nth(i).click();
    await delay(i===chords.length-1 ? 1750 : 1210);
  }
  assert.match(await q("#gsInstruction").innerText(),/Chord 1 of 6/);
  await tap("#rec-toggle");
  await q("#take-save").waitFor();
  await p.waitForFunction(()=>document.querySelector(".tk-preview video")?.readyState>=2);
  const actual = await q("#take-export").evaluate(async a=>{
    const ac = new AudioContext();
    const bytes = await (await fetch(a.href)).arrayBuffer();
    const audio = await ac.decodeAudioData(bytes.slice(0));
    await ac.close();
    const video = document.querySelector(".tk-preview video");
    return {width:video.videoWidth,height:video.videoHeight,bytes:bytes.byteLength,duration:audio.duration,
      peak:audio.getChannelData(0).reduce((m,x)=>Math.max(m,Math.abs(x)),0)};
  });
  assert.equal(actual.width,1280);
  assert.equal(actual.height,720);
  assert(actual.duration>7 && actual.peak>.01);
  const [file] = await Promise.all([p.waitForEvent("download"),tap("#take-export")]);
  const dest = out && join(out,"Starfield-test"+extname(file.suggestedFilename()));
  if (out) await file.saveAs(dest);
  assert.equal((await stat(dest || await file.path())).size,actual.bytes);
  console.log("PASS recording, microphone denial, no gesture credit for taps, exported file",chords,actual);
  await tap("#take-trim");
  await q("#take-in").focus();
  await p.keyboard.press("ArrowRight");
  await p.waitForFunction(()=>!document.querySelector(".tk-preview video").seeking);
  await tap("#take-preview");
  await p.waitForFunction(()=>document.querySelector(".tk-preview video").currentTime>.85);
  await snap("07-trim");
  await tap("#take-preview");
  await tap("#take-save");
  await q("#take-save").waitFor({state:"detached"});
  await tap('nav [href="#studio"]');
  await q("#recording-list a.row").waitFor();
  await p.reload();
  await tap("#recording-list a.row");
  await q("#take-retake").waitFor();
  assert.match(await q(".tk-state").textContent(),/privately/);
  await tap("#take-retake");
  await q("#rec-toggle").waitFor();
  assert.equal(await q("#toneSelect").inputValue(),"guitar");
  assert.deepEqual(await q("#gsPads button").allTextContents(),chords);
  assert.equal(await q("#rec-mic").getAttribute("aria-pressed"),"false");
  assert.equal(await q("#rec-format").inputValue(),"starfield");
  assert.equal(await p.evaluate(()=>window.requests),0);
  await p.setViewportSize({width:390,height:844});
  await q("#rec-format").selectOption("audio");
  await tap("#rec-toggle");
  await q('#instrument[data-recording="true"]').waitFor();
  for (const i of [2,3,5]) {
    await q("#gsPads button").nth(i).click();
    await delay(930);
  }
  await tap("#rec-toggle");
  await q(".tk-wave").waitFor();
  await snap("06-audio");
  await tap("#take-retake");
  await q("#rec-toggle").waitFor();
  assert.equal(await q("#rec-format").inputValue(),"audio");
  await tap("#rec-toggle");
  await q('#instrument[data-recording="true"]').waitFor();
  await q("#gsPads button").first().click();
  await delay(2300);
  await tap('nav [href="#studio"]');
  await q("#recording-list a.row").nth(2).waitFor();
  assert.match(await q("#recording-list").innerText(),/Recording Drafts/);
  await delay(350);
  assert.equal(new URL(p.url()).hash,"#studio");
  await q("#recording-list .tk-list").last().locator(".row").first().click();
  await q("#take-save").waitFor();
  assert.match(await q(".tk-info").innerText(),/ended early/);
  assert.deepEqual(errors,[]);
  console.log("PASS private save, reload, retake settings, mobile waveform and interrupted draft.");
} finally { await browser.close(); }
