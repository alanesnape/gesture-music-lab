// Serve the repository at GML_URL, then run node tests/ux/journeys.cjs.
// All data lives in a new browser context. There is no real camera or mic.
// The browser synthesizes, scores, encodes, stores and plays actual media.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const base=new URL(process.env.GML_URL || "http://127.0.0.1:57952/");
assert(["http:","https:"].includes(base.protocol) && ["127.0.0.1","localhost","[::1]"].includes(base.hostname),
  "Run the test suite on a local server.");
base.hash="";

function observeOutput(){
  // The initial about:blank tab has no MediaDevices object in Chrome.
  if(location.protocol==="about:")return;
  window.devices=[];
  Object.defineProperty(navigator.mediaDevices,"getUserMedia",{value:async constraints=>{
    window.devices.push({video:!!constraints.video,audio:!!constraints.audio});
    throw new DOMException("Denied by test","NotAllowedError");
  }});
  // Tap only post-limiter output. Count-in clicks use a different path.
  // Do not replace Web Audio, the instrument or its audio clock.
  window.outputs=[];
  const connect=AudioNode.prototype.connect;
  AudioNode.prototype.connect=function(...args){
    const result=connect.apply(this,args);
    if(this instanceof WaveShaperNode && args[0]===this.context.destination){
      const analyser=this.context.createAnalyser();
      connect.call(this,analyser);
      const samples=new Float32Array(analyser.fftSize);
      window.outputs.push({
        context:this.context,
        audible(){
          if(this.context.state!=="running")return false;
          analyser.getFloatTimeDomainData(samples);
          return samples.some(n=>Math.abs(n)>.003);
        }
      });
    }
    return result;
  };
  window.played=[];
  document.addEventListener("gesturelab:preview",event=>played.push(event.detail.chord));
}

(async()=>{
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL || "chrome",headless:true,
    args:["--mute-audio","--use-fake-device-for-media-stream","--disable-background-networking","--no-proxy-server"]});
  const errors=[],blocked=[];
  const context=await browser.newContext({viewport:{width:1366,height:850},permissions:[],hasTouch:true,
    acceptDownloads:true,serviceWorkers:"block",reducedMotion:"reduce"});
  await context.route("**/*",route=>{
    const u=new URL(route.request().url());
    if(u.origin===base.origin || ["data:","blob:"].includes(u.protocol)) return route.continue();
    blocked.push(u.hostname);
    return route.abort();
  });
  await context.addInitScript(observeOutput);
  context.on("page",tab=>tab.on("pageerror",error=>errors.push(error.message)));
  let page=await context.newPage();
  const click=s=>page.locator(s).first().click();
  const see=s=>page.locator(s).first().waitFor({state:"visible",timeout:10000});
  const set=async(s,value)=>{
    await page.fill(s,String(value));
    await page.locator(s).blur();
  };
  const checkSound=()=>page.waitForFunction(()=>outputs.at(-1)?.audible(),null,{timeout:6000});
  const quiet=()=>page.waitForFunction(()=>outputs.every(n=>n.context.state==="closed"),null,{timeout:6000});
  const stage=()=>see("#instrument:not([inert]) #rec-toggle");
  const recordings=()=>page.evaluate(async()=>{
    const db=await import("./assets/lab/take-store.js");
    return db.listTakes();
  });
  const projects=()=>page.evaluate(()=>JSON.parse(localStorage.getItem("gesture-music-lab.studio.v1.projects.v2")).projects);
  async function enter(){
    page.setDefaultTimeout(12000);
    await page.goto(base.href);
    await see(".overture");
    assert.deepEqual(await page.evaluate(()=>devices),[]);
  }
  async function startTake(){
    await click("#rec-toggle");
    await see('#capture-slot[data-state="recording"]');
    assert.equal(await page.textContent("#stage-voice"),"Recording");
  }
  async function finishTake(audio=false){
    await click("#rec-toggle");
    await see(".tk-review");
    await quiet();
    if(audio) {
      await page.locator(".tk-preview audio").evaluate(media=>media.play());
    } else {
      await see("#take-cover");
      await click("#take-cover");
      await page.waitForFunction(()=>document.querySelector(".tk-preview video")?.videoWidth>0);
    }
    await page.waitForFunction(()=>document.querySelector(".tk-preview :is(video,audio)")?.currentTime>.08);
    await page.locator(".tk-preview :is(video,audio)").evaluate(media=>media.pause());
    assert.equal(await page.locator("#take-error").isVisible(),false);
    const take=(await recordings()).find(t=>t.id===new URL(page.url()).hash.split("/")[1]);
    assert(take?.complete && take.bytes>1500 && !take.silent && !take.interrupted,"Missing playable media");
    assert.equal(take.status,"draft");
    return take;
  }
  async function shortTake(audio=false){
    await startTake();
    await page.locator("#gsPads button").first().tap();
    await checkSound();
    await page.waitForTimeout(500);
    await page.locator("#gsPads button").nth(1).tap();
    await page.waitForTimeout(750);
    return finishTake(audio);
  }
  async function saveTake(id){
    await click("#take-save");
    await page.waitForSelector("#take-save",{state:"detached"});
    assert.equal((await recordings()).find(t=>t.id===id)?.status,"saved");
  }
  async function exportFile(take){
    const [download]=await Promise.all([page.waitForEvent("download"),click("#take-export")]);
    assert.equal(await download.failure(),null);
    const bytes=[];
    for await(const chunk of await download.createReadStream())bytes.push(chunk);
    const file=Buffer.concat(bytes);
    assert.equal(file.length,take.bytes,"Exported file has a different size");
    // Compare to the exact bytes in IndexedDB, not just the displayed extension.
    const hash=await page.evaluate(async id=>{
      const {getTake}=await import("./assets/lab/take-store.js");
      const {blob}=await getTake(id);
      return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer())));
    },take.id);
    assert.deepEqual(Array.from(require("node:crypto").createHash("sha256").update(file).digest()),hash);
    console.log("  Verified",download.suggestedFilename(),file.length,"bytes");
    await download.delete();
  }

  try {
    await enter();
    assert.match(await page.locator(".overture").innerText(),/hands|gestures/i);
    await click('[data-listen="blue-hour"]');
    await see("#mini:not([hidden])");
    await checkSound();
    await click('[data-start="blue-hour"]');
    await stage();
    await quiet();
    assert.equal(await page.isVisible("#mini"),false);
    await click('#coachNext[data-step="sound"]');
    await click('#coachNext[data-step="pads"]');
    await page.locator('#gsPads button[aria-current]').tap();
    await checkSound();
    await click('#coachNext[data-step="continue"]');
    await see('#stage[data-phase="count"]');
    assert.deepEqual(await page.evaluate(()=>devices),[]);
    await click("#leave-performance");
    await see(".overture");
    await quiet();
    console.log("PASS 1  Preview, onboarding, first note and real audio release");

    await click('a[href="#explore/templates"]');
    await page.selectOption("#facet-Difficulty","Easy");
    await click('[data-start="blue-hour"]');
    await stage();
    assert.equal(await page.isVisible("#stageCoach"),false);
    await see("#ghost-layer");
    assert.equal(await page.textContent("#changeName"),"A");
    const chords=await page.locator("#gsPads button").allTextContents();
    assert.deepEqual(chords,["D","A","G","Em","G","D"]);
    await startTake();
    await see('#stage[data-phase="count"]');
    // Use real key events at the visible chord boundaries. Each chord needs
    // a new press and real elapsed audio time, including the one-beat G.
    await page.keyboard.down("Space");
    for(let i=0;i<chords.length;i++){
      await page.waitForFunction(index=>{
        const stage=document.querySelector("#stage");
        return stage.dataset.phase==="playing" &&
          document.querySelectorAll("#gsPads button")[index].hasAttribute("aria-current");
      },i,{timeout:9000});
      if(i) {
        await page.keyboard.up("Space");
        await page.keyboard.down("Space");
      }
      await page.waitForFunction(()=>document.querySelector("#stage").dataset.matching==="true",null,{timeout:2000});
      assert.equal(await page.textContent("#gsGoal"),chords[i]);
      assert.equal(await page.getAttribute("#stage","data-matches"),String(i));
      await checkSound();
    }
    await see('#stage[data-phase="done"]');
    await page.keyboard.up("Space");
    assert.equal(await page.getAttribute("#stage","data-matches"),"6");
    assert.match(await page.textContent("#holdMessage"),/6 on pads/);
    const first=await finishTake();
    assert(first.durationMs>16500 && first.session.songId==="blue-hour");
    await saveTake(first.id);
    await click(".tk-top a");
    await see('.st-track a[href="#take/'+first.id+'"]');
    console.log("PASS 2  Guided Blue Hour, all 6 holds, video replay and private save");

    // The independent remix supplies a real project for the returning visit.
    await click('nav a[href="#explore"]');
    await click('[data-remix="blue-hour"]');
    await see("#arr-play");
    const remixID=new URL(page.url()).hash.split("/")[1];
    assert.notEqual(remixID,"blue-hour");
    await page.selectOption("#tone","guitar");
    await set("#bpm",84);
    await click("#arr-save");
    await page.fill("#name-form #name","Blue Hour · Guitar take");
    await click("#name-form button");
    await page.waitForSelector("#sheet",{state:"hidden"});
    const stored=await projects();
    const remix=stored.find(p=>p.uid===remixID);
    const copy=stored.find(p=>p.parentId===remixID && p.kind==="version");
    assert(remix?.kind==="remix" && remix.parentId==="blue-hour" && copy && copy.uid!==remixID);
    assert.equal(copy.settings.tone,"guitar");
    assert.equal(copy.song.bpm,84);
    const original=await page.evaluate(async()=> (await import("./assets/lab/catalog.js")).templates.find(s=>s.id==="blue-hour"));
    assert.equal(original.bpm,66);
    assert.equal(original.tone,"warmSynth");
    console.log("PASS 6  Remix saved as a separate version, original score intact");

    await page.close();
    page=await context.newPage();
    await enter();
    await click('[data-resume="'+remixID+'"]');
    await see("#arr-play");
    assert.equal(await page.inputValue("#tone"),"guitar");
    await page.selectOption("#tone","cello");
    await page.selectOption("#guide","free");
    await click("#arr-play");
    await stage();
    assert.equal(await page.inputValue("#toneSelect"),"cello");
    assert.equal(await page.isVisible("#stageCoach"),false);
    const second=await shortTake();
    assert.equal(second.session.tone,"cello");
    assert.notEqual(second.id,first.id);
    await saveTake(second.id);
    assert.equal((await projects()).find(p=>p.uid===copy.uid).settings.tone,"guitar","Edited remix changed saved version");
    assert.equal((await recordings()).filter(t=>t.status==="saved").length,2);
    console.log("PASS 3  New tab, resume project, cello performance and second recording");

    await click('nav a[href="#create"]');
    await click('a[href="#create/composer"]');
    for(const chord of ["C","Am","F","G7"])await click('[data-add-chord="'+chord+'"]');
    assert.equal(await page.inputValue("#progression"),"C Am F G7");
    await click("#undo-chord");
    assert.equal(await page.inputValue("#progression"),"C Am F");
    await click("#redo-chord");
    await page.fill("#progression","Cmaj7 Am7 | Dm7 G7");
    await set("#pad-bpm",112);
    await page.fill("#sketch-title","Window seat");
    await click("#pad-loop");
    await click("[data-audition-creation]");
    await see("[data-audition-creation][data-transport=Pause]");
    await checkSound();
    await click("[data-audition-creation]");
    await see("[data-audition-creation][data-transport=Resume]");
    await click("[data-audition-creation]");
    await see("[data-audition-creation][data-transport=Pause]");
    await click("#arrange-draft");
    await see("#arr-play");
    assert.equal(await page.inputValue("#bpm"),"112");
    await page.selectOption("#tone","brightSynth");
    await page.selectOption("#guide","free");
    await click("#arr-play");
    await stage();
    assert.deepEqual(await page.locator("#gsPads button").allTextContents(),["Cmaj7","Am7","Dm7","G7"]);
    const custom=await shortTake();
    assert.equal(custom.session.songId,"custom");
    assert.equal(custom.session.tone,"brightSynth");
    await exportFile(custom);
    console.log("PASS 4  Chord pads, typed progression, undo/redo, loop transport, Customize and export");

    await click('nav a[href="#create"]');
    await page.fill("#music-prompt","A nostalgic cello arrangement for a rainy afternoon, 90 BPM");
    await click("#brief [type=submit]");
    await see("#play-created");
    const result=await page.locator(".creation-result").innerText();
    assert.match(result,/Nostalgic/);
    assert.match(result,/90 BPM/);
    assert.match(result,/Cello/);
    await click("[data-audition-creation]");
    await see("[data-audition-creation][data-transport=Pause]");
    await checkSound();
    const generated=await page.locator(".generated-steps span").count();
    await click("#play-created");
    await stage();
    await quiet();
    assert.equal(await page.locator("#gsPads button").count(),generated);
    await page.locator("#gsPads button").first().tap();
    await checkSound();
    await click("#leave-performance");
    await see("#play-created");
    await quiet();
    console.log("PASS 5  Local generation, preview, playable generated score");

    assert.deepEqual(await page.evaluate(()=>devices),[]);
    await click('a[href="#create/free"]');
    await stage();
    await click("#cameraToggle");
    await see('#stage[data-camera="error"]');
    assert.match(await page.textContent("#startupStatus"),/chords|pads/i);
    await page.locator("#gsPads button").first().tap();
    await checkSound();
    await click("#gsSettings");
    await page.selectOption("#rec-format","audio");
    await click("#gsClose");
    const audio=await shortTake(true);
    assert.equal(audio.mode,"audio");
    assert(audio.mime.startsWith("audio/"));
    await exportFile(audio);
    assert.deepEqual(await page.evaluate(()=>devices),[{video:true,audio:false}]);
    console.log("PASS 7  Simulated denial, touch fallback, audio recording, playback and export");
    assert.deepEqual(errors,[]);
    assert.deepEqual(blocked,[]);
    console.log("PASS 7 journeys, no page errors or external requests");
  } catch(error) {
    console.error("FAIL",page.url(),errors,blocked);
    console.error(await page.evaluate(()=>({
      stage:{...document.querySelector("#stage")?.dataset},
      contexts:window.outputs?.map(o=>o.context.state),
      controls:document.querySelector("#content")?.innerText.slice(0,500)
    })).catch(()=>null));
    throw error;
  } finally {await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
