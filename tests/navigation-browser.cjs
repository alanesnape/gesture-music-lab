// node tests/navigation-browser.cjs http://127.0.0.1:4391/ outputs/phase3-ui/nav
// Pass "-" as the output directory to run in memory. This script never signs in.
const fs = require("node:fs/promises");
const path = require("node:path");
const assert = require("node:assert/strict");
const {chromium} = require("playwright");
const base = new URL(process.argv[2]);
if (!["http:","https:"].includes(base.protocol) || base.search || base.hash || base.username || base.password || !base.pathname.endsWith("/") || !process.argv[3]) {
  throw Error("Pass a clean site root ending in / and an output directory (or -).");
}
const out = process.argv[3] === "-" ? null : path.resolve(process.argv[3]);
const shots = [
  ["desktop",1440,960,"light"],["phone",390,844,"light"],
  ["dark",1440,960,"dark"],["phone-dark",390,844,"dark"]
];
const save = async (name,doc) => { if(out) await fs.writeFile(path.join(out,name),JSON.stringify(doc,null,2)+"\n"); };
async function check(browser,[mode,width,height,colorScheme]) {
  const mobile = width<=500;
  const ctx = await browser.newContext({viewport:{width,height},colorScheme,isMobile:mobile,hasTouch:mobile,
    deviceScaleFactor:1,locale:"en-US",permissions:[],serviceWorkers:"block"});
  const report = {mode,width,height,colorScheme,errors:[],blocked:[],screens:[],browser:browser.version(),url:base.href};
  const p = await ctx.newPage();
  const q = s=>p.locator(s), click = s=>q(s).click(), show = s=>q(s).first().waitFor({state:"visible"});
  p.setDefaultTimeout(16000);
  p.setDefaultNavigationTimeout(50000);
  await ctx.route("**/*",route=>{
    const req=route.request(), target=new URL(req.url());
    if(!["GET","HEAD","OPTIONS"].includes(req.method()) || target.origin!==base.origin ||
       !target.pathname.startsWith(base.pathname) || target.pathname.includes("/auth/v1/")) {
      report.blocked.push([req.method(),target.pathname]);return route.abort();
    }
    return route.continue();
  });
  p.on("pageerror",err=>report.errors.push(err.message));
  p.on("response",res=>{
    const {pathname}=new URL(res.url());
    if(res.status()>=400 && !pathname.endsWith("/config.local.json"))report.errors.push([res.status(),pathname]);
  });
  const nav = async dest=>{
    await click('nav a[href="#'+dest+'"]');
    await show('nav a[aria-current="page"][href="#'+dest+'"]');
  };
  const snap = async (name,live=false)=>{
    if(!live)await p.evaluate(()=>scrollTo(0,0));
    const size=await p.evaluate(async()=>{
      await document.fonts.ready;
      const art=new Set();
      for(const node of document.querySelectorAll("#content *,#sidebar *")){
        if (!node.getClientRects().length) continue;
        for(const pseudo of [null,"::before","::after"]){
          const value=getComputedStyle(node,pseudo).backgroundImage;
          for(const m of value.matchAll(/url\("([^"]+)"\)/g))art.add(m[1]);
        }
      }
      await Promise.all([...document.images].filter(img=>img.getClientRects().length).map(img=>img.decode()));
      await Promise.all([...art].map(async url=>{const img=new Image();img.src=url;await img.decode()}));
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
      return {width:innerWidth,scrollWidth:document.documentElement.scrollWidth,art:art.size};
    });
    assert(size.scrollWidth<=size.width+1,name+" horizontal overflow "+size.scrollWidth+" vs "+size.width);
    if(out)await p.screenshot({path:path.join(out,mode+"-"+name+".png"),animations:live?"allow":"disabled"});
    report.screens.push({name,...size});
  };
  try {
    const res=await p.goto(base.href,{waitUntil:"domcontentloaded"});
    assert(res && res.ok(),"Site HTML unavailable");
    await show(".home-feature .vinyl");
    await nav("studio");
    await show("#arrangement-empty .first-take");
    await snap("01-studio-empty");
    await nav("home");await show(".home-feature [data-preview]");await snap("02-home");
    const play='.home-feature [data-preview]',disc='.home-feature .vinyl';
    assert.equal(await q(play).getAttribute("aria-pressed"),"false");
    await click(play);await show(play+'[aria-pressed="true"]');await show(disc);
    report.vinyl=await q(disc).evaluate(el=>{const s=getComputedStyle(el.querySelector(".record-label") || el);
      return {animation:s.animationName,state:s.animationPlayState,width:el.offsetWidth,height:el.offsetHeight};});
    assert.notEqual(report.vinyl.animation,"none");assert.equal(report.vinyl.state,"running");
    await p.waitForTimeout(300);await snap("03-playing",true);
    await click(play);await show(play+'[aria-pressed="false"]');
    assert.equal(await q(disc).evaluate(el=>getComputedStyle(el.querySelector(".record-label")||el).animationPlayState),"paused");
    await click('[data-tab="following"]');await show('[data-tab="following"][aria-pressed="true"]');
    await click('[data-tab="for-you"]');await show(play);
    await nav("explore");await show("#results .tile");await snap("04-explore");
    const grid='[data-layout="grid"]',list='[data-layout="list"]';
    const pressed=s=>show(s+'[aria-pressed="true"]');
    await pressed(grid);
    const titles=()=>q("#results h3").allTextContents();
    const initial=await titles();
    assert(initial.includes("Blue Hour"));assert.equal(new Set(initial).size,initial.length);
    await click("#feature [data-preview]");await show(".hero-cue:not([hidden]) b");await show(".hero-cue .heard");
    report.firstChord=await q(".hero-cue b").innerText();assert(report.firstChord);
    await snap("05-chord-preview",true);
    await click("#feature [data-preview]");await q(".hero-cue").waitFor({state:"hidden"});
    await click(list);await pressed(list);await show("#results .track-list .track");
    assert.deepEqual(await titles(),initial);await snap("06-list");
    await p.reload({waitUntil:"domcontentloaded"});await pressed(list);await show("#results .track");
    assert.deepEqual(await titles(),initial);report.viewPreserved=true;
    await q("#search").fill("blue HOUR");
    assert.deepEqual(await titles(),["Blue Hour"]);await q("#feature").waitFor({state:"hidden"});
    const bookmark='[data-bookmark="blue-hour"]';
    await click("#results "+bookmark);await pressed("#results "+bookmark);
    await click(grid); await pressed(grid);await show("#results .tile");await pressed("#results "+bookmark);
    assert.deepEqual(await titles(),["Blue Hour"]);await nav("studio");await pressed(bookmark);
    await p.reload({waitUntil:"domcontentloaded"});await pressed(bookmark);report.bookmarkReloaded=true;
    await q('#content a[href="#edit/blue-hour"]').first().click();await show("#tone");
    await q("#tone").selectOption("cello");await click('[data-shift="-1"]');
    await click('a[href="#perform/blue-hour"]');await show("#instrument:not([inert])");await show("#gsPads button");
    await q("#gsPads button").first().click();await show(".gs-hearing");
    report.soundingChord=await q("#chordDisplay").innerText();assert(report.soundingChord.includes("D♭"));
    await nav("home");await show(".home-feature [data-open]");
    await p.reload({waitUntil:"domcontentloaded"});await show(".home-feature [data-open]");
    assert.equal(await q(".home-feature h2").innerText(),"Blue Hour");
    assert.match(await q(".home-feature").innerText(),/Deep Cello/);
    await snap("07-recent");
    await click(play);await show(play+'[aria-pressed="true"]');await click(play);await show(play+'[aria-pressed="false"]');
    await click(".home-feature [data-open]");await show("#tone");assert.equal(await q("#tone").inputValue(),"cello");
    assert.equal(await q('output[aria-label="Semitones"]').innerText(),"−1");report.resumed=true;
    await nav("studio");await pressed(bookmark);await show("[data-open]");
    await snap("08-studio");
    assert.deepEqual(report.blocked,[]);assert.deepEqual(report.errors,[]);
    report.ok=true;
    console.log("PASS",mode,report.screens.length,"views",JSON.stringify(report.vinyl),report.soundingChord);
  } catch (e) {
    report.ok=false;report.error=e.message;report.route=new URL(p.url()).hash;
    if(out) await p.screenshot({path:path.join(out,mode+"-failure.png")}).catch(()=>{});
    console.error("FAIL",mode,report.route,e.stack,report.errors,report.blocked);process.exitCode=1;
  } finally {
    await ctx.close();
    await save(mode+".json",report);
  }
  return report;
}
(async()=>{
  if(out)await fs.mkdir(out,{recursive:true});
  const browser=await chromium.launch({channel:"chrome"});
  try {
    const plans=process.env.UI_MODE?shots.filter(x=>x[0]===process.env.UI_MODE):shots;
    assert(plans.length,"Unknown UI_MODE");
    const results=[];
    for(let i=0;i<plans.length;i+=2)results.push(...await Promise.all(plans.slice(i,i+2).map(plan=>check(browser,plan))));
    console.log("Complete",results.filter(r=>r.ok).length,"of",results.length,base.href);
  } finally {await browser.close()}
})().catch(e=>{console.error(e.stack);process.exitCode=1});
