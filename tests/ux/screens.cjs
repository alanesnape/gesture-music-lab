// Capture live pages in isolated test profiles. AXE_PATH optionally points to axe.min.js.
const {chromium}=require("playwright");
const path=require("node:path");
const fs=require("node:fs");
const assert=require("node:assert/strict");
const url=new URL(process.env.GML_URL||"http://127.0.0.1:57952/");
assert(["localhost","127.0.0.1"].includes(url.hostname));
const folder=path.resolve(process.argv[2]||"test-results");
fs.mkdirSync(folder,{recursive:true});
const audit=[],errors=[];
(async()=>{
  const browser=await chromium.launch({channel:"chrome",args:["--mute-audio","--use-fake-device-for-media-stream"]});
  try{
    console.log("Chrome",browser.version());
    for(const [width,height,theme] of [[1440,960,"light"],[390,844,"dark"],[375,812,"light"],[1440,960,"dark"]]){
      const screen=width<700?"mobile":"desktop";
      const page=await browser.newPage({viewport:{width,height},colorScheme:theme,isMobile:width<700,hasTouch:width<700});
      page.setDefaultTimeout(8000);
      page.on("pageerror",e=>errors.push(e.message));
      page.on("response",r=>{if(r.status()>=400)errors.push(r.status()+" "+r.url())});
      const click=s=>page.locator(s).first().click();
      const goto=async(hash,ready)=>{
        await page.goto(url.href+"#"+hash);
        await page.waitForSelector(ready);
      };
      const shot=async name=>{
        await page.waitForTimeout(480);
        const label=name+"-"+screen+"-"+theme;
        assert(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),label);
        await page.screenshot({path:path.join(folder,label+".png")});
        if(process.env.AXE_PATH){
          if(!await page.evaluate(()=>!!globalThis.axe))await page.addScriptTag({path:process.env.AXE_PATH});
          const violations=await page.evaluate(async()=>{
            const result=await axe.run(document,{runOnly:{type:"tag",values:["wcag2a","wcag2aa","wcag21a","wcag21aa"]}});
            return result.violations.map(v=>({id:v.id,impact:v.impact,targets:v.nodes.map(x=>x.target.join(" ")).slice(0,5),
              first:v.nodes[0].failureSummary}));
          });
          audit.push({label,violations});
          console.log(label,violations.map(v=>v.id).join(" ")||"pass");
        }
      };
      await goto("explore","#featured-pose");
      await shot("Explore");
      await click('[data-listen="blue-hour"]');
      await page.waitForSelector("#mini:not([hidden])");await shot("Player");
      await click("#mini [data-close]");
      await goto("explore/templates","#results");await shot("Templates");
      await goto("explore/performances","main article");await shot("Performances");
      await goto("create","#brief");await shot("Create");
      await click("[data-example]");await click("#brief [type=submit]");
      await page.waitForSelector("#play-created");await shot("Generated");
      await click("#save-created");
      await goto("create/composer","#chords");
      for(const chord of ["C","Am","F","G"])await click('[data-add-chord="'+chord+'"]');
      await shot("Composer");
      await goto("explore","#featured-pose");
      await click('[data-remix="blue-hour"]');await page.waitForSelector("#arr-play");await shot("Editor");
      await click("#arr-play");await page.waitForSelector("#instrument:not([inert]) #rec-toggle");
      await shot("Performance");
      await click("#gsSettings");await shot("Settings");await click("#gsClose");
      await click("#gsPads button");await page.waitForSelector("#stage[data-audio=running]");
      await click("#rec-toggle");await page.waitForSelector("#capture-slot[data-state=recording]");
      await page.keyboard.down("Space");await page.waitForSelector("#stage[data-phase=playing]");
      await page.waitForTimeout(1100);await page.keyboard.up("Space");await click("#rec-toggle");
      await page.waitForFunction(()=>document.querySelector(".tk-media video")?.videoWidth>0);
      await shot("Review");
      await click("#take-save");await page.waitForTimeout(200);
      await goto("studio/recordings",".st-track");await shot("Recordings");
      await goto("studio","main [data-studio-open]");await shot("Studio");
      await page.close();
    }
  }finally{
    fs.writeFileSync(path.join(folder,"checks.json"),JSON.stringify({audit,errors},null,2));
    await browser.close();
  }
  assert.deepEqual(errors,[]);
  console.log("Captured complete set",folder);
})()
