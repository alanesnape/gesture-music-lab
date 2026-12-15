// Isolated browser integration test. The only inputs are the project's real
// synthesizer, an explicit test tone and a two-color canvas. No physical
// microphone or camera is requested. Run with node tests/capture-browser.mjs.
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";

const assets = new Set(["/assets/music.js","/assets/lab/capture.js","/assets/lab/recording-stars.js"]);
const server=createServer(async (req,res)=>{
  if (req.url==="/") {
    res.setHeader("Content-Type","text/html");
    res.end('<!doctype html><title>Recording isolation</title><div style="position:fixed;inset:0;background:lime">UI CANARY</div>');
  } else if (assets.has(req.url)) {
    res.setHeader("Content-Type","text/javascript");
    res.end(await readFile(new URL(".."+req.url,import.meta.url)));
  } else {res.writeHead(404);res.end();}
});
await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
let browser;
try {
  browser=await chromium.launch({channel:"chrome"});
  const page=await browser.newPage({permissions:[]});
  const errors=[];
  page.on("pageerror",err=>errors.push(err.message));
  page.on("console",msg=>{if (msg.type()==="log") console.log(msg.text());});
  await page.goto("http://127.0.0.1:"+server.address().port);
  await page.evaluate(async()=>{
    const { SynthEngine }=await import("/assets/music.js");
    const { captureSupport,startCapture }=await import("/assets/lab/capture.js");
    const check=(value,why)=>{if (!value) throw Error(why);};
    const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
    const timed=async(p,label,ms=5500)=>{
      let timer;
      try {
        return await Promise.race([p,new Promise((_,reject)=>{
          timer=setTimeout(()=>reject(Error("Timeout: "+label)),ms);
        })]);
      } finally {clearTimeout(timer);}
    };
    const synth=new SynthEngine();
    synth.ensureContext();
    const ctx=synth.ctx, source=synth.waveShaper;
    await ctx.resume();
    synth.setTone("warmSynth");
    const play=()=>{synth.playNotes([440]);synth.setVolume(.32);};
    const decode=async blob=>ctx.decodeAudioData(await blob.arrayBuffer());
    const peak=data=>data.reduce((n,v)=>Math.max(n,Math.abs(v)),0);
    const samples=(buffer,from,to)=>buffer.getChannelData(0).slice(buffer.sampleRate*from,buffer.sampleRate*to);
    const magnitude=(buffer,from,to,hz)=>{
      const a=samples(buffer,from,to);
      let re=0, im=0;
      for(let i=0;i<a.length;i++) {
        const phase=i*2*Math.PI*hz/buffer.sampleRate;
        re+=Math.cos(phase)*a[i];im+=Math.sin(phase)*a[i];
      }
      return 2*Math.hypot(re,im)/a.length;
    };
    check(["audio","starfield","camera"].every(captureSupport) && !captureSupport("screen"),"Supported modes");
    let requests=0;
    const deny=async()=>{ requests++;throw new DOMException("Denied by the test.","NotAllowedError"); };
    Object.defineProperty(navigator.mediaDevices,"getUserMedia",{value:deny,writable:true,configurable:true});
    for(const opt of [{mode:"camera"},{mode:"audio",mic:true},{mode:"audio",aspect:"bad"}]) {
      const err=await startCapture({source,...opt}).then(()=>null,e=>e);
      check(err,"Should reject unsupported or denied inputs");
    }
    check(requests===1,"Only one explicit microphone request was allowed");
    const silent=await startCapture({source,mode:"audio"});
    await delay(750);
    const stopped=silent.stop();
    check(stopped===silent.stop() && stopped===silent.done,"Stopping is idempotent");
    const quiet=await timed(stopped,"silent recording");
    const pcm=await decode(quiet.blob);
    check(quiet.silent && peak(pcm.getChannelData(0))<.0001 && !quiet.interrupted,
      "A silent take must have no synthesized sound");
    check(silent.stream.getTracks().every(t=>t.readyState==="ended"),"Recording tracks released");
    console.log("PASS silent input, denied microphone, missing camera, duplicate stop and cleanup.");

    // A test-only 937 Hz carrier stands in for the mic. Gate each stem alone
    // and then together, and verify the frequencies after encoding + decoding.
    const fixture=ctx.createMediaStreamDestination(), voice=ctx.createOscillator(), volume=ctx.createGain();
    voice.frequency.value=937;volume.gain.value=.18;voice.connect(volume).connect(fixture);voice.start();
    navigator.mediaDevices.getUserMedia=async constraints=>{
      check(constraints.video===false && constraints.audio,"Microphone request does not ask for camera");
      requests++;return fixture.stream;
    };
    const chunks=[], meters=[], warnings=[];
    const session=await startCapture({source,mode:"audio",mic:true,musicGain:1,vocalGain:0,
      onChunk:async(blob,index,meta)=>{await delay(20);chunks.push({blob,index,meta});},
      onMeter:m=>meters.push(m),onError:e=>warnings.push(e.message)});
    play();await delay(850);
    session.setLevels({musicGain:0,vocalGain:1});await delay(850);
    session.setLevels({musicGain:1,vocalGain:1});await delay(900);
    const mixed=await timed(session.stop(),"mixed recording");synth.stop();voice.stop();
    check(!mixed.interrupted && !mixed.silent && mixed.peak>.04,"Audible mix");
    check(fixture.stream.getTracks().every(t=>t.readyState==="ended"),"Microphone released");
    check(meters.some(m=>m.vocal>.1&&m.music>.05) && warnings.length===0,"Live meters");
    check(chunks.length>0 && chunks.every((part,i)=>part.index===i),"Ordered chunks");
    const rebuilt=new Blob(chunks.map(c=>c.blob));
    check(rebuilt.size===mixed.blob.size,"Complete journal including final tail");
    const restored=await decode(rebuilt);
    const bands=[[.25,.6],[1.08,1.55],[1.99,2.35]].map(([a,b])=>
      [magnitude(restored,a,b,440),magnitude(restored,a,b,937)]);
    check(bands[0][0]>.04 && bands[0][1]<.005 && bands[1][0]<.005 && bands[1][1]>.04 &&
      bands[2].every(v=>v>.04),"Independent mix levels "+JSON.stringify(bands));
    console.log("PASS audio decode, stem isolation and mixed spectra "+JSON.stringify(bands.map(row=>row.map(x=>+x.toFixed(4)))));

    const input=document.createElement("canvas");input.width=640;input.height=480;
    const paint=input.getContext("2d"); let changed=false;
    function fill() {paint.fillStyle=changed?"#2255ee":"#ee3322";paint.fillRect(0,0,640,480);}
    fill();
    const frameTimer=setInterval(fill,30);
    const video=document.createElement("video");
    video.muted=true;video.playsInline=true;
    video.srcObject=input.captureStream(30);
    await timed(video.play(),"camera fixture");
    const checkVideo=async(take,aspect,a,b)=>{
      const view=document.createElement("video");
      view.muted=true;view.playsInline=true;
      const url=URL.createObjectURL(take.blob);
      view.src=url;
      await timed(view.play(),"play encoded video");
      view.pause();
      check(view.videoWidth===a && view.videoHeight===b && take.aspect===aspect,"Video dimensions");
      const decoded=await decode(take.blob);
      const drift=Math.abs(decoded.duration-view.duration);
      check(!Number.isFinite(view.duration) || drift<.28,"Encoded track duration drift "+drift);
      check(Math.abs(decoded.duration-take.durationMs/1000)<.32,"Wall time vs audio duration");
      const frame=document.createElement("canvas");
      frame.width=48;frame.height=48;
      const target=frame.getContext("2d",{willReadFrequently:true});
      const pixel=async seconds=>{
        const ready=new Promise(r=>view.addEventListener("seeked",r,{once:true}));
        view.currentTime=seconds;
        await timed(ready,"frame seek");
        target.drawImage(view,0,0,48,48);
        return target.getImageData(24,24,1,1).data;
      };
      if(take.mode==="camera") {
        const red=await pixel(.22), blue=await pixel(1.15);
        check(red[0]>190 && red[1]<110 && blue[2]>180 && blue[1]<130,"Only source pixels, no lime UI");
        let lo=.24,hi=1.14;
        for (let i=0;i<5;i++) {
          const mid=(lo+hi)*.5;
          const c=await pixel(mid);
          if(c[0]>c[2])lo=mid;else hi=mid;
        }
        const onset=decoded.getChannelData(0).findIndex(x=>Math.abs(x)>.02)/decoded.sampleRate;
        const skew=Math.abs(onset-(lo+hi)*.5);
        check(onset>.2 && skew<.22,"Camera change and sound onset offset "+skew);
        console.log("PASS camera video pixel isolation and onset skew "+Math.round(1000*skew)+" ms");
      } else {
        const p=await pixel(.5);
        check(p[2]>p[0] && p[1]<210,"Expected a blue starfield and no green UI layer");
        check(peak(decoded.getChannelData(0))>.05,"Video has live audio");
      }
      view.removeAttribute("src");view.load();URL.revokeObjectURL(url);
      console.log("PASS "+take.mimeType+" "+a+"×"+b+" decoded audio "+decoded.duration.toFixed(3)+"s, A/V duration difference "+Math.round(drift*1000)+" ms.");
    };
    const live=await startCapture({source,mode:"camera",aspect:"9:16",video});
    check(live.canvas!==input && !live.canvas.isConnected,"Camera output canvas is separate");
    await delay(660);changed=true;fill();play();await delay(1100);
    const camera=await timed(live.stop(),"camera");synth.stop();
    check(video.srcObject.getVideoTracks()[0].readyState==="live","Borrowed camera preserved");
    await checkVideo(camera,"9:16",720,1280);
    clearInterval(frameTimer);video.srcObject.getTracks().forEach(t=>t.stop());video.srcObject=null;
    for(const [aspect,w,h] of [["16:9",1280,720],["1:1",960,960]]) {
      const partial=[],controller=new AbortController();
      const take=await startCapture({source,mode:"starfield",aspect,signal:controller.signal,
        onChunk:async(blob,index,meta)=>{partial.push(blob);check(meta.width===w,"Chunk dimensions");}});
      check(!take.canvas.isConnected && take.stream.getTracks().length===2,"Clean separate track pair");
      play();await delay(aspect==="16:9" ? 3900 : 1500);
      if (aspect==="16:9") {
        check(partial.length>0,"First decodable draft must be available before stopping");
        const prefix=await decode(new Blob(partial));
        check(prefix.duration>0 && peak(prefix.getChannelData(0))>.03,"Playable interim draft");
        console.log("PASS pre-stop journal decoded "+prefix.duration.toFixed(3)+"s.");
        take.stop();
      } else controller.abort();
      const result=await timed(take.done,"starfield");
      check(result.interrupted===(aspect==="1:1"),"Interrupted take retained");
      check(new Blob(partial).size===result.blob.size,"Video journal is byte complete");
      check(take.stream.getTracks().every(t=>t.readyState==="ended"),"Tracks released");
      synth.stop();
      await checkVideo(result,aspect,w,h);
    }
    // A late permission result must be stopped even while the caller has left.
    const pending=ctx.createMediaStreamDestination(), ctrl=new AbortController();
    let grant;
    navigator.mediaDevices.getUserMedia=()=>new Promise(resolve=>{grant=resolve;});
    const result=startCapture({source,mode:"audio",mic:true,signal:ctrl.signal}).catch(e=>e);
    ctrl.abort();
    check((await result).name==="AbortError","Cancel a pending device request");
    grant(pending.stream);await delay(50);
    check(pending.stream.getTracks()[0].readyState==="ended","Late stream closed");
    check(ctx.state==="running" && requests===2,"No unintended device requests");
    await ctx.close();
    console.log("PASS late microphone grant released and interrupted take retained.");
  });
  assert.deepEqual(errors,[]);
} finally {
  await browser?.close();
  server.close();
}
