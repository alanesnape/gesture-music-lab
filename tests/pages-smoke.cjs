/* Usage: [REQUIRE_EMAIL=1] node tests/pages-smoke.cjs https://example.org/gesture-music-lab/ outputs/phase3-live
   Browser contexts are temporary. Block writes, service workers and any auth request apart from public provider availability. */
const {chromium}=require('playwright'), assert=require('node:assert/strict'), fs=require('node:fs'), path=require('node:path');
const base=new URL(process.argv[2]), out=path.resolve(process.argv[3]);
if (base.username || base.password || base.search || base.hash || !['http:','https:'].includes(base.protocol)) throw Error('Pass a clean site root URL only');
if (!base.pathname.endsWith('/')) base.pathname+='/';
fs.mkdirSync(out,{recursive:true});
async function run(browser,device,viewport) {
 const mobile=device==='phone';
 const ctx=await browser.newContext({permissions:[],viewport,isMobile:mobile,hasTouch:mobile,deviceScaleFactor:1,serviceWorkers:'block'});
 const p=await ctx.newPage(), errors=[], blocked=[], network=[];
 const q=s=>p.locator(s), click=s=>q(s).click(), wait=s=>q(s).first().waitFor(), go=async hash=>{await p.goto(base.href+'#'+hash,{waitUntil:'domcontentloaded'})};
 const details={device,viewport,errors,blocked,network};
 p.setDefaultTimeout(12000);
 p.setDefaultNavigationTimeout(40000);
 p.on('pageerror',e=>errors.push(e.message));
 p.on('response',r=>{
   const u=new URL(r.url());
   if (u.origin===base.origin&&r.status()>=400&&!u.pathname.endsWith('/config.local.json')) errors.push(r.status()+' '+u.pathname);
   if (u.pathname==='/auth/v1/settings') network.push({settings:r.status()});
 });
 await ctx.route('**/*',r=>{
   const req=r.request(),u=new URL(req.url());
   if(!['HEAD','OPTIONS','GET'].includes(req.method()) || (u.pathname.includes('/auth/v1/')&&u.pathname!=='/auth/v1/settings')){
     blocked.push(req.method()+' '+u.pathname);return r.abort();
   }
   return r.continue();
 });
 const snap=async name=>{
   await p.evaluate(async()=>{await document.fonts.ready;await Promise.all([...document.images].map(i=>i.decode().catch(()=>{})));});
   await p.waitForTimeout(160);
   assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Horizontal overflow in '+name);
   await p.screenshot({path:path.join(out,device+'-'+name+'.png'),animations:'disabled'});
 };
 const semitones=()=>q('output[aria-label="Semitones"]').innerText();
 try{
   await go('explore'); await wait('#results .tile');
   const names=await q('#results h3').allTextContents(); details.templates=[await q('#feature h2').innerText(),...names];
   assert(details.templates.length>=8); assert(details.templates.includes('Blue Hour'));
   assert.equal(new Set(details.templates).size,details.templates.length);
   await snap('01-explore');
   await q('#search').fill('blue hour');
   assert.deepEqual(await q('#results h3').allTextContents(),['Blue Hour']);
   await click('#results [data-bookmark="blue-hour"]');
   await wait('#results [data-bookmark="blue-hour"][aria-pressed=true]');
   await click('#results .caption a[href="#edit/blue-hour"]'); await wait('#tone');
   assert.equal(await semitones(),'0');
   assert.equal(await q('[data-step-index="0"]').innerText(),'D');
   await click('[data-shift="-1"]');assert.equal(await semitones(),'−1');
   const low=await q('[data-step-index="0"]').innerText();
   await click('[data-shift="1"]');await click('[data-shift="1"]');assert.equal(await semitones(),'+1');
   const high=await q('[data-step-index="0"]').innerText();
   assert.notEqual(low,high);assert.notEqual(low,'D');assert.notEqual(high,'D');
   details.transposition={low,high};
   await click('[data-preview="editor"]');await wait('[data-step-index="1"][aria-pressed="true"]');
   await click('[data-preview="editor"]');details.previewAdvanced=true;
   await click('nav [href="#studio"]');await click('.profile-launch[href="#profile"]');await wait('#mp-tone');
   const prefs={tone:'cello',gesture:'fixed-right',rate:'0.75',style:'Cinematic'};
   for(const [k,v] of Object.entries(prefs)) await q('#mp-'+k).selectOption(v);
   await click('#save-profile');await wait('#delete-profile');await p.reload({waitUntil:'domcontentloaded'});await wait('#delete-profile');
   for(const [k,v] of Object.entries(prefs)) assert.equal(await q('#mp-'+k).inputValue(),v);
   details.profileReloaded=true;await p.evaluate(()=>scrollTo(0,0));await snap('02-profile');
   await go('edit/blue-hour');await wait('#tone');
   if(await semitones()==='0') await click('[data-shift="1"]');
   assert.equal(await semitones(),'+1');
   await click('[data-edit-preset="profile"]');await wait('#apply-change');
   assert.match(await q('.variant').nth(1).innerText(),/Deep Cello/);
   await snap('03-compare');await click('#apply-change');await q('#sheet').waitFor({state:'hidden'});
   assert.equal(await q('#tone').inputValue(),'cello');assert.equal(await semitones(),'+1');
   const version='Blue Hour · Cello';
   await click('[data-action="save"]');await q('#name-form #name').fill(version);await click('#name-form .primary');
   await q('#sheet').waitFor({state:'hidden'});
   await click('nav [href="#studio"]');await wait('[data-open]');await p.reload({waitUntil:'domcontentloaded'});
   await wait('[data-bookmark="blue-hour"][aria-pressed=true]');await wait('[data-open]');
   await snap('04-studio');await q('[data-open]').filter({hasText:version}).click();await wait('#tone');
   assert.equal(await q('#tone').inputValue(),'cello');assert.equal(await semitones(),'+1');
   details.versionReloaded=true;
   await click('a[href="#perform/blue-hour"]');await wait('#instrument:not([inert])');await wait('#gsPads button');
   assert.equal(await q('#gsGoal').innerText(),high);assert.equal(await q('#toneSelect').inputValue(),'cello');
   await p.evaluate(()=>scrollTo(0,0)); await snap('05-perform');
   await q('#gsPads button').first().click();await wait('.gs-hearing');
   details.pad=await q('#chordDisplay').textContent();
   assert(details.pad.includes(high));
   if(!mobile){
     await q('#rec-format').selectOption('audio');await click('#rec-toggle');await wait('#instrument[data-recording=true]');
     await q('#gsPads button').nth(1).click();await p.waitForTimeout(1380);await click('#rec-toggle');await wait('#take-save');
     details.recording=await q('#take-export').evaluate(async a=>{
       const data=await(await fetch(a.href)).arrayBuffer(), ac=new AudioContext();
       const samples=await ac.decodeAudioData(data.slice(0));await ac.close();
       return {seconds:samples.duration,bytes:data.byteLength,peak:samples.getChannelData(0).reduce((m,n)=>Math.max(m,Math.abs(n)),0)};
     });
     assert(details.recording.seconds>0.75&&details.recording.bytes>1000&&details.recording.peak>.005);
     await snap('06-recording');await click('#take-save');await q('#take-save').waitFor({state:'detached'});
     await go('studio');await wait('#recording-list a.row');await p.reload({waitUntil:'domcontentloaded'});await wait('#recording-list a.row');
     details.takeReloaded=true;
   }
   await go('studio');await wait('.profile-launch');await click('#account > button');await wait('#prefs-save');
   if(await q('#sign-in').isVisible()){
     await click('#sign-in');
     await q('#auth-address:visible, #auth-error:not(:empty):visible').first().waitFor({timeout:35000});
     details.email=await q('#auth-address').isVisible();details.google=await q('#auth-google').isVisible();
     await snap('07-account');
     assert(details.email||details.google,'No working login provider displayed');
   }else{details.email=false;details.google=false;await snap('07-account');}
   if(process.env.REQUIRE_EMAIL==='1')assert(details.email,'Email login not enabled');
   assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);
   details.success=true;
   console.log('PASS',JSON.stringify(details));
 }catch(e){
   details.success=false;details.error=e.message.split('\n')[0];details.route=new URL(p.url()).hash;
   console.error('FAIL',device,e.message,JSON.stringify(details));
   await p.screenshot({path:path.join(out,device+'-failure.png')}).catch(()=>{});process.exitCode=1;
 }finally{await ctx.close();fs.writeFileSync(path.join(out,device+'.json'),JSON.stringify(details,null,2));}
}
(async()=>{
 const browser=await chromium.launch({channel:'chrome'});
 try{console.log('Chrome',browser.version(),base.href);await Promise.all([run(browser,'desktop',{width:1440,height:960}),run(browser,'phone',{width:390,height:844})]);}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exitCode=1});
