// A fresh browser profile per viewport. Only the generated Starfield is
// recorded, and no camera or microphone request can reach a real device.
const assert = require("node:assert/strict");
const { chromium } = require("playwright");

const url = new URL(process.env.GML_URL || "http://127.0.0.1:57952/");
assert(["http:", "https:"].includes(url.protocol) &&
  ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname), "Use a local preview server.");
const screens = [[375,812], [390,844], [768,1024], [1024,768], [1440,900], [1920,1080]];
const problems = [];
let screensChecked=0, viewsChecked=0, namedControls=0;

function inspect({focused, destination}) {
  const errors=[];
  const $=s=>document.querySelector(s);
  const visible=el=>el && el.checkVisibility({visibilityProperty:true,opacityProperty:true}) &&
    !el.closest("details:not([open]) > :not(summary)");
  const label=el=>el.id || el.getAttribute("aria-label") || el.textContent.trim().slice(0,28) || el.tagName;
  const box=el=>el.getBoundingClientRect();
  const root=document.documentElement;
  const dialog=$("dialog[open]");
  if(root.scrollWidth>innerWidth+1)errors.push("Horizontal scroll "+root.scrollWidth+"px");
  if($("main").scrollWidth>$("main").clientWidth+1)errors.push("Main content overflow");
  if(document.documentElement.lang!=="en" || !document.title)errors.push("Missing language or title");
  if(!matchMedia("(prefers-reduced-motion: reduce)").matches ||
    $(".leaving-page,.cover-flight") || $("#shell").style.transform)errors.push("Page motion despite reduced motion");
  if(visible($("#sidebar"))===focused)errors.push("Incorrect navigation visibility");
  const nav=Array.from(document.querySelectorAll("#sidebar nav a"));
  if(!focused) {
    const labels=nav.map(el=>el.textContent.trim()).join("|");
    if(labels!=="Explore|Create|My Studio")errors.push("Unexpected destinations "+labels);
    const active=nav.filter(el=>el.hasAttribute("aria-current"));
    if(active.length!==1 || active[0].hash!=="#"+destination)errors.push("Wrong active destination");
    for(const link of nav) {
      const rect=box(link);
      if(rect.height<40 || rect.width<44 || rect.bottom>innerHeight+1 || rect.top<0)
        errors.push("Navigation target "+label(link));
    }
    if(innerWidth<=768 && box(nav[0]).top<innerHeight-110)errors.push("Bottom navigation misplaced");
    if(innerWidth>=1024 && box(nav[0]).top>100)errors.push("Desktop navigation misplaced");
  }
  const mini=$("#mini");
  if(visible(mini)){
    if(focused || box(mini).bottom>innerHeight+1 || mini.scrollWidth>mini.clientWidth+1)
      errors.push("Player outside browsing layout");
    if(innerWidth<=768 && box(mini).bottom>box($("#sidebar nav")).top)errors.push("Player covers navigation");
    const reserve=parseFloat(getComputedStyle($("#shell")).paddingBottom);
    if(reserve<innerHeight-box(mini).top-1)errors.push("No scroll space behind mini player");
  }
  const ids=new Set();
  for(const el of document.querySelectorAll("[id]")){
    if(ids.has(el.id))errors.push("Duplicate id "+el.id);
    ids.add(el.id);
  }
  const controls=[...(dialog||document).querySelectorAll("button,a[href],summary,input,select,textarea")];
  const boxes=[];
  for(const el of controls){
    if(!visible(el)||el.closest("[inert],.skip"))continue;
    const rect=box(el), name=label(el);
    if(rect.width<1 || rect.height<1)continue;
    for(const attr of ["aria-labelledby","aria-controls","aria-describedby"]){
      if(el.hasAttribute(attr))for(const id of el.getAttribute(attr).split(/\s+/))
        if(!ids.has(id))errors.push(name+" references missing "+id);
    }
    // Only horizontal chord rails deliberately extend beyond the viewport.
    const rail=el.closest("#gsPads,.jam-chords,.shared-chords");
    if(!rail && (rect.left< -1||rect.right>innerWidth+1))errors.push("Off-screen "+name);
    if(rail && (rect.left<box(rail).left-1||rect.right>box(rail).right+1))continue;
    const layer=el.closest("#sidebar,#mini,#shell,dialog,footer");
    for(const other of boxes){
      if(layer!==other.layer)continue;
      const a=other.rect;
      const x=Math.min(a.right,rect.right)-Math.max(a.left,rect.left);
      const y=Math.min(a.bottom,rect.bottom)-Math.max(a.top,rect.top);
      // Album artwork opens details. Its overlaid preview button owns only
      // the corner, so neither control covers the other's center.
      if(x>2&&y>2 && (!el.closest(".album-image") ||
        el.closest(".album-image")!==other.el.closest(".album-image")))
        errors.push("Control overlap "+other.name+" / "+name+" ("+Math.round(x)+"×"+Math.round(y)+")");
    }
    boxes.push({el,name,rect,layer});
  }
  if(dialog && !dialog.contains(document.activeElement))errors.push("Focus outside open dialog");
  if(dialog && dialog.scrollWidth>dialog.clientWidth+1)errors.push("Horizontal dialog scroll");
  return [...new Set(errors)];
}

async function run(browser,width,height) {
  const mobile=width<=768;
  const context=await browser.newContext({
    viewport:{width,height},isMobile:mobile,hasTouch:mobile,reducedMotion:"reduce",
    colorScheme:[390,1024,1920].includes(width)?"dark":"light",serviceWorkers:"block",permissions:[]
  });
  const page=await context.newPage();
  page.setDefaultTimeout(6500);
  const ax=await context.newCDPSession(page);
  const click=s=>page.locator(s).first().click();
  const wait=s=>page.locator(s).first().waitFor();
  const press=(s,key="Enter")=>page.locator(s).first().press(key);
  const log=error=>problems.push(width+" "+page.url().split("#")[1]+" • "+error);
  page.on("pageerror",e=>log(e.message));
  page.on("response",r=>{if(r.status()>=400)log(r.status()+" "+r.url());});
  await context.route("**/*",route=>{
    const u=new URL(route.request().url());
    if(u.origin===url.origin||["data:","blob:"].includes(u.protocol))return route.continue();
    log("External request "+u.origin);
    return route.abort();
  });
  await context.addInitScript(()=>{
    window.devicesRequested=0;
    for(const method of ["getUserMedia","getDisplayMedia"]){
      Object.defineProperty(navigator.mediaDevices,method,{value:async()=>{
        window.devicesRequested++;
        throw new DOMException("No devices in layout test","NotAllowedError");
      }});
    }
  });
  async function audit(destination) {
    const focused=destination==="focus";
    await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    const issues=await page.evaluate(inspect,{focused,destination});
    for(const issue of issues)log(issue);
    // Read computed names from Chromium's accessibility tree rather than
    // assuming an icon, placeholder or nearby text labels a control.
    const {nodes}=await ax.send("Accessibility.getFullAXTree");
    const roles=["button","link","textbox","searchbox","combobox","slider","spinbutton","checkbox","radio","dialog","tab"];
    for(const node of nodes)if(!node.ignored && roles.includes(node.role?.value)){
      if(node.name?.value?.trim())namedControls++;
      else {
        const {node:el}=await ax.send("DOM.describeNode",{backendNodeId:node.backendDOMNodeId});
        log("Unnamed "+node.role.value+" "+el.nodeName+" "+el.attributes.slice(0,6).join(" "));
      }
    }
    viewsChecked++;
  }
  async function escape(opener){
    await page.keyboard.press("Escape");
    await page.locator("dialog[open]").waitFor({state:"hidden"});
    assert(await page.evaluate(s=>document.activeElement.matches(s),opener),"Focus did not return to "+opener);
  }
  try {
    await page.goto(url.href);
    await wait("#featured-pose");
    assert.equal(await page.evaluate(()=>innerWidth),width);
    await audit("explore");
    // The skip link and the first tab stop must both work without a pointer.
    await page.focus(".brand");
    await page.keyboard.press("Shift+Tab");
    assert(await page.evaluate(()=>document.activeElement.matches(".skip")),"Missing skip link");
    await page.keyboard.press("Enter");
    assert(await page.evaluate(()=>document.activeElement.id==="content"),"Skip link missed main");
    await page.keyboard.press("Tab");
    assert(await page.evaluate(()=>document.activeElement.matches(".subtabs a:focus-visible") &&
      getComputedStyle(document.activeElement).outlineStyle!=="none"),"No visible keyboard focus");
    await press(".album-actions [data-listen]");
    await wait("#mini [data-toggle]");
    await press("#mini [data-toggle]","Space");
    await wait('#mini [aria-label="Resume preview"]');
    await audit("explore");
    await press('nav a[href="#create"]');
    await wait("#music-prompt");
    await wait("#mini [data-toggle]");
    await audit("create");
    await press("#mini [data-close]");
    await press(".music-options summary");
    await page.fill("#music-prompt","A quiet cello at dusk");
    await press("#brief [type=submit]");
    await wait("#customize-created");
    await audit("create");
    await click('a[href="#create/composer"]');
    await wait("#progression");
    await press("[data-add-chord]");
    assert((await page.inputValue("#progression")).length>0);
    await audit("create");
    await click('a[href="#create/free"]');
    await wait("#instrument:not([inert]) #rec-toggle");
    await audit("focus");
    await click("#leave-performance");
    await wait("#progression");
    await press("[data-action=search]");
    await wait("#search");
    assert(await page.evaluate(()=>document.activeElement.id==="search"),"Search field did not receive focus");
    await audit("explore");
    await press(".album-image [data-info]");
    await wait("#sheet[open]");
    await audit("explore");
    await escape("[data-info]");
    await click('[data-favorite="sunroom"]');
    await click('a[href="#explore/performances"]');
    await wait(".performance-demo");
    await audit("explore");
    await click('nav a[href="#explore"]');
    await wait("#featured-pose");
    await click(".album-actions [data-remix]");
    await wait("#arr-save");
    await press(".arr-controls summary");
    await press(".arr-score summary");
    await audit("focus");
    await press("[data-edit-preset=soft]");
    await wait("#apply-change");
    await audit("focus");
    await escape("[data-edit-preset=soft]");
    await press("#arr-play");
    await wait("#instrument:not([inert]) #rec-toggle");
    await audit("focus");
    await press("#gsSettings");
    await wait("#stage-settings[open]");
    await press("#rec-mix");
    await audit("focus");
    await escape("#gsSettings");
    await press("[data-guide=assisted]");
    await audit("focus");
    await press("[data-guide=guided]");
    await press("#gsPads button");
    await wait("#stage[data-audio=running]");
    await click("#rec-toggle");
    await wait('#capture-slot[data-state="recording"]');
    await click("#gsPads button:nth-child(2)");
    await page.waitForFunction(()=>document.querySelector("#rec-toggle time").textContent!=="00:00");
    await click("#rec-toggle");
    await wait("#take-save");
    await page.waitForFunction(()=>document.querySelector(".tk-screen video")?.videoWidth>0);
    await audit("studio");
    await click("#take-save");
    await page.locator("#take-save").waitFor({state:"hidden"});
    await click('nav a[href="#studio"]');
    await wait(".st-track");
    await audit("studio");
    for(const tab of ["recordings","published","saved"]){
      await click('.subtabs a[href="#studio/'+tab+'"]');
      await wait(tab==="published"?".quiet-state":tab==="recordings"?".st-review":".st-cover");
      await audit("studio");
    }
    assert.equal(await page.evaluate(()=>devicesRequested),0,"Unexpected device request");
    screensChecked++;
    console.log("Checked",width+"×"+height);
  }catch(e){log(e.message.slice(0,360));}
  finally{await context.close();}
}

(async()=>{
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||"chrome",headless:true,
    args:["--mute-audio","--use-fake-device-for-media-stream","--disable-background-networking"]});
  try {
    for(const [width,height] of screens)await run(browser,width,height);
  }finally{await browser.close();}
  console.log(screensChecked,"viewports,",viewsChecked,"page or dialog states,",namedControls,"named controls sampled");
  assert.deepEqual(problems,[]);
})().catch(error=>{console.error(error);process.exitCode=1;});
