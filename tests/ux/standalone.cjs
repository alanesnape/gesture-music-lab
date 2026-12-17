const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {pathToFileURL}=require("node:url");
const url=pathToFileURL(process.argv[2]).href;
(async()=>{
  const b=await chromium.launch({channel:"chrome",args:["--mute-audio","--use-fake-device-for-media-stream"]});
  try{
    const errors=[],traffic=[];
    const p=await b.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    p.on("pageerror",e=>errors.push(e.message));
    await p.context().setOffline(true);
    p.on("request",r=>{if(/^https?:/.test(r.url()))traffic.push(r.url().slice(0,100));});
    p.setDefaultTimeout(6000);
    await p.goto(url);
    await p.click('[data-listen="blue-hour"]');
    await p.waitForSelector('#mini:not([hidden])');
    await p.click('[data-remix="blue-hour"]');
    await p.click("#arr-share");
    const code=await p.inputValue("#arrangement-link");
    assert(code.startsWith("#share/"));
    assert(!code.includes("file:"));
    await p.keyboard.press("Escape");
    await p.click("#arr-play");
    await p.waitForSelector("#instrument:not([inert]) #rec-toggle");
    await p.click("#gsPads button:first-child");
    await p.waitForSelector("#stage[data-audio=running]");
    await p.click("#rec-toggle");await p.waitForSelector("#capture-slot[data-state=recording]");
    await p.waitForTimeout(1100);await p.click("#rec-toggle");
    await p.waitForFunction(()=>document.querySelector(".tk-media video")?.videoWidth>0);
    await p.click("#take-save");await p.waitForTimeout(300);
    await p.goto(url+"#studio/recordings");await p.waitForSelector("main .st-track");
    await p.click("#account button");await p.click('[data-action="import"]');
    await p.fill("#share-code",code);await p.click("#import-song button");
    await p.waitForSelector("#play-shared");
    assert.deepEqual(traffic,[]);assert.deepEqual(errors,[]);
    console.log("PASS standalone guest file, no network, preview, remix, sound, video, save, import");
  } finally{await b.close();}
})()
