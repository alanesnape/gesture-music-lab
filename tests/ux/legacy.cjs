const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const url=new URL(process.env.GML_URL||'http://127.0.0.1:57952/');
assert(["localhost","127.0.0.1"].includes(url.hostname));
(async()=>{
  const browser=await chromium.launch({channel:"chrome",args:["--mute-audio","--use-fake-device-for-media-stream"]});
  try{
    const page=await browser.newPage({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
    const failures=[];
    page.on("pageerror",e=>failures.push(e.message));
    page.setDefaultTimeout(5000);
    await page.goto(url.href);
    const stored=await page.evaluate(async()=>{
      const {itemFor,initial,templateById,storageKey}=await import("./assets/lab/library.js");
      const {defaultProfile}=await import("./assets/lab/preferences.js");
      const song=templateById("after-rain");
      const v=itemFor(song,{...initial(song),shift:3,tone:"guitar"});
      v.name="My original score";
      const source={versions:[v],bookmarks:["sunroom"],history:[],recent:[],draft:"A private note",
        attachment:"blue-hour",profile:{...defaultProfile(),tone:"cello"},freeTone:"guitar"};
      localStorage.setItem(storageKey,JSON.stringify(source));
      sessionStorage.setItem("gml.chords","G C D G");
      sessionStorage.setItem("gml.chords.sketch.v1",JSON.stringify({text:"C Am F G",tone:"cello"}));
      return source;
    });
    await page.goto(url.href+"#studio");
    await page.reload();
    await page.getByText("My original score",{exact:true}).first().waitFor();
    await page.click('[data-action="notes"]');
    assert.equal(await page.inputValue("#note"),stored.draft);
    assert.equal(await page.inputValue("#attach"),stored.attachment);
    await page.fill("#note","A new note");
    await page.keyboard.press("Escape");
    await page.waitForSelector("#sheet",{state:"hidden"});
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem("gesture-music-lab.studio.v1.before-v2"))),stored);
    await page.click("[data-studio-open]");
    await page.waitForSelector("#arr-save");
    assert.equal(await page.inputValue("#tone"),"guitar");
    await page.goto(url.href+"#profile");
    await page.waitForSelector("#mp-tone");
    assert.equal(await page.inputValue("#mp-tone"),"cello");
    await page.goto(url.href+"#create/composer");
    await page.waitForSelector("#progression");
    assert.equal(await page.inputValue("#progression"),"C Am F G");
    assert.equal(await page.inputValue("#pad-tone"),"cello");
    await page.goto(url.href+"#studio/saved");
    await page.getByText("Sunroom",{exact:true}).first().waitFor();
    const after=await page.evaluate(()=>JSON.parse(localStorage.getItem("gesture-music-lab.studio.v1")));
    assert.deepEqual(after.versions,stored.versions);
    assert.deepEqual(after.profile,stored.profile);
    assert.deepEqual(failures,[]);
    console.log("PASS v1 versions, bookmarks, preferences, attachment, private note, backup and chord sketch");
  }finally{await browser.close();}
})()
