// Browser integration for the private recording library, editing and real export.
// Run with node tests/takes-browser.mjs on a machine with Chrome and Playwright.
// All media originates in this isolated test context. No personal device input.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const base = new URL("../",import.meta.url);
const fixture = `<!doctype html><html lang="en"><meta charset="UTF-8"><meta name="viewport" content="width=device-width">
<link rel="stylesheet" href="/assets/lab/base.css"><link rel="stylesheet" href="/assets/lab/library.css">
<link rel="stylesheet" href="/assets/lab/takes.css"><title>Take checks</title>
<style>main {width:min(1100px,92%);margin:32px auto}</style>
<main></main><script type="module">
import * as takes from '/assets/lab/takes.js';
import {startCapture} from '/assets/lab/capture.js';
window.lab=takes;
const main=document.querySelector("main");
let dispose;
window.route=()=>{
  dispose?.();
  main.replaceChildren();
  const id=location.hash.split("/")[1];
  dispose = id ? takes.mountTake(main,id,{onRetake:session=>window.retake=session}) : takes.mountTakes(main);
};
window.addEventListener("hashchange",route); route();
window.record=async (mode,id,quiet=false)=>{
  const ctx=new AudioContext();
  await ctx.resume();
  const tone=ctx.createOscillator(), source=ctx.createGain();
  source.gain.value=quiet?0:.2;
  tone.frequency.value=330;
  tone.connect(source);
  tone.start();
  const session={songId:"blue-hour",tone:"guitar",settings:{shift:-2}};
  const aspect="16:9";
  await takes.createDraft({id,title:"Blue Hour",mode,aspect,session});
  let flushed=0;
  const take=await startCapture({source,mode,aspect,
    onChunk:async(blob,index,info)=>{await takes.appendChunk(id,blob,info.elapsedMs);flushed++;}});
  // Recorder timeslices are approximate. Wait for a journal entry before
  // requesting the final chunk, even on a busy machine.
  const deadline=performance.now()+5500;
  await new Promise(r=>setTimeout(r,2400));
  while(!flushed && performance.now()<deadline) await new Promise(r=>setTimeout(r,100));
  const result=await take.stop();
  tone.stop();
  await ctx.close();
  const parts=await takes.getTake(id);
  if(parts.blob.size!==result.blob.size) throw Error("Chunk journal mismatch");
  await takes.finishDraft(id,result);
  return {silent:result.silent,parts:parts.parts,bytes:result.blob.size};
};
</script></html>`;
const server = createServer(async (req,res)=>{
  const path=new URL(req.url,"http://127.0.0.1").pathname;
  if (path==="/") {res.setHeader("Content-Type","text/html");return res.end(fixture);}
  if (!/^\/assets\/[A-Za-z0-9/-]+\.(js|css)$/.test(path)) {res.writeHead(404);return res.end();}
  try {
    res.setHeader("Content-Type",path.endsWith(".css")?"text/css":"text/javascript");
    res.end(await readFile(new URL("."+path,base)));
  } catch { res.writeHead(404);res.end(); }
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
let browser;
try {
  browser=await chromium.launch({channel:"chrome"});
  const context=await browser.newContext({permissions:[],viewport:{width:1280,height:900}});
  // Optionally exercise the browser's WebM fallback with native WebM codecs.
  if (process.env.TAKE_WEBM) await context.addInitScript(()=>{
    const supports=MediaRecorder.isTypeSupported.bind(MediaRecorder);
    MediaRecorder.isTypeSupported=type=>type.includes("webm") && supports(type);
  });
  const page=await context.newPage();
  const errors=[];
  page.on("pageerror",e=>{ errors.push(e.message); console.error(e.message); });
  page.setDefaultTimeout(11000);
  const $ = s=>page.locator(s);
  const snap=async name=>{ if (process.env.TAKE_PROOF) await page.screenshot({path:process.env.TAKE_PROOF+"/"+name+".png",fullPage:true}); };
  await page.goto("http://127.0.0.1:"+server.address().port+"/");
  await page.waitForFunction(()=>window.lab);
  const source = await page.evaluate(()=>window.record("audio","a1"));
  assert.ok(source.parts>=2 && source.bytes>2000 && !source.silent);
  await $('a[href="#take/a1"]').click();
  await $("#take-trim").waitFor();
  await page.reload();
  await $("#take-save").waitFor();
  await page.waitForFunction(()=>document.querySelector("audio")?.readyState>=2);
  await snap("take-audio");
  await $("#take-save").click();
  await $("#take-save").waitFor({state:"detached"});
  assert.equal(await page.evaluate(async()=> (await lab.getTake("a1")).status),"saved");
  await $("#take-rename").click();
  await $("dialog input").fill("A/B <testing>");
  await $("dialog button[type=submit]").click();
  await page.waitForFunction(()=>document.querySelector("h1").textContent==="A/B <testing>");
  await $("#take-retake").click();
  assert.deepEqual(await page.evaluate(()=>window.retake),{songId:"blue-hour",tone:"guitar",settings:{shift:-2}});
  const [download]=await Promise.all([page.waitForEvent("download"),$("#take-export").click()]);
  assert.equal((await readFile(await download.path())).length,source.bytes);
  assert.match(download.suggestedFilename(),/^A_B _testing_\./);
  console.log("PASS private draft, refresh, save, rename, retake settings, downloaded file and bytes",source);
  async function edit() {
    await $("#take-trim").click();
    await page.evaluate(()=>{
      for (const [id,val] of [["in",3],["out",15],["gain",50]]) {
        const el = document.querySelector("#take-"+id);
        el.value=val;
        el.dispatchEvent(new Event("input",{bubbles:true}));
      }
    });
    await $("#take-preview").click();
    await page.waitForFunction(()=>document.querySelector("audio,video").currentTime>.4);
    await $("#take-preview").click();
    await snap("take-edit");
    const old=page.url();
    await $("#take-copy").click();
    await page.waitForFunction(url=>location.href!==url,old);
    await page.waitForFunction(()=>document.querySelector("h1")?.textContent.endsWith(" · Edit"));
    return page.evaluate(async()=>{
      const current=await lab.getTake(location.hash.split("/")[1]);
      const media=document.querySelector("audio,video");
      const ctx=new AudioContext();
      let peak=0, length=0;
      try {
        const decoded=await ctx.decodeAudioData(await current.blob.arrayBuffer());
        for (const v of decoded.getChannelData(0)) peak=Math.max(peak,Math.abs(v));
        length=decoded.duration;
      } finally { await ctx.close(); }
      return {peak,length,mime:current.mime,status:current.status,silent:current.silent,aspect:current.aspect};
    });
  }
  const audio = await edit();
  assert.equal(audio.mime,"audio/wav");
  assert.equal(audio.status,"saved");
  assert.ok(audio.peak>.07 && audio.peak<.15 && Math.abs(audio.length-1.2)<.02);
  assert.equal(await page.evaluate(async()=> (await lab.getTake("a1")).blob.size),source.bytes);
  console.log("PASS decoded WAV trimming and level adjustment; original preserved",audio);
  await $("#take-delete").click();
  await $("dialog button[type=button]").click();
  assert.equal(await page.evaluate(async()=> (await lab.listTakes()).length),2);
  await $("#take-delete").click();
  await $("dialog button[type=submit]").click();
  await $('a[href="#take/a1"]').waitFor();
  assert.equal(await page.evaluate(async()=> (await lab.listTakes()).length),1);
  const videoSource=await page.evaluate(()=>window.record("starfield","v1"));
  await $('a[href="#take/v1"]').click();
  await $("#take-trim").waitFor();
  await page.waitForTimeout(500);
  await snap("take-starfield");
  assert.equal(await $("video").evaluate(el=>el.videoWidth),1280);
  assert.ok(!videoSource.silent);
  const video=await edit();
  console.log("Video result",video);
  assert.ok(video.mime.startsWith("video/") && !video.silent);
  assert.ok(video.peak>.04 && video.peak<.18 && Math.abs(video.length-1.2)<.28);
  await page.waitForFunction(()=>document.querySelector("video").readyState>=2);
  assert.deepEqual(await $("video").evaluate(el=>[el.videoWidth,el.videoHeight]),[1280,720]);
  console.log("PASS video trimming, audio gain and playable clean copy");
  await page.setViewportSize({width:320,height:700});
  await page.emulateMedia({colorScheme:"dark"});
  await $("#take-trim").click();
  await snap("take-narrow");
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await $('a[href="#studio"]').click();
  await page.evaluate(async()=>{
    const original=await lab.getTake("a1");
    await lab.createDraft({id:"journal",mode:"audio",title:"Recovered"});
    const split=Math.floor(original.blob.size/2);
    await lab.appendChunk("journal",original.blob.slice(0,split,original.mime),1000);
    await lab.appendChunk("journal",original.blob.slice(split,undefined,original.mime),2000);
  });
  await page.reload();
  await $('a[href="#take/journal"]').click();
  await page.waitForFunction(()=>document.querySelector("audio")?.readyState>=2);
  assert.match(await $("main").innerText(),/recovered file/i);
  await $("a[href='#studio']").click();
  const quiet=await page.evaluate(()=>window.record("audio","quiet",true));
  assert.ok(quiet.silent);
  await $('a[href="#take/quiet"]').click();
  await page.getByText(/No sound was detected/).waitFor();
  await page.reload();
  await $("#take-export").waitFor();
  assert.deepEqual(errors,[]);
  console.log("PASS cancel/delete, 320px layout, interrupted chunk recovery after reload and silent-take warning");
} finally {
  await browser?.close();
  server.close();
}
