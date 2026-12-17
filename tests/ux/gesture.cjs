// Start a local server at the repository root. Run node tests/ux/gesture.cjs
// or add --perfect to hold every chord. Chrome is muted. Only the camera
// frames and MediaPipe landmarks are synthetic. The app's gesture decoder,
// playback, beat clock, anticipation, hold scoring and cleanup all run normally.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const url = new URL(process.env.GML_URL || 'http://127.0.0.1:57952/');
assert(['http:', 'https:'].includes(url.protocol) &&
  ['127.0.0.1','localhost','[::1]'].includes(url.hostname), 'Serve the test app locally.');
url.hash = 'perform/blue-hour';
const perfect = process.argv.includes('--perfect');
const width = Number(process.env.WIDTH || 1120);
const steps = ['D','A','G','Em','G','D'];
const starts = [0,4,6,8,11,12,16];
const detector=`
  export const FilesetResolver={forVisionTasks:async()=>({})};
  export const HandLandmarker={createFromOptions:async()=>({
    close(){window.fakeHands.closed++;},
    detectForVideo(video,ts){return window.fakeHands.detect(video,ts)}
  })};
`;
function fakeCamera({perfect}) {
 const sim=window.fakeHands={calls:0,denied:0,closed:0,detections:0,events:[],input:'D'};
 // Only a muted 640×480 canvas, no native media device functions reachable.
 const media=navigator.mediaDevices;
 Object.defineProperty(media,'getUserMedia',{value:async o=>{
   if(o.audio || !o.video){sim.denied++;throw Error('Only synthetic video allowed');}
   sim.calls++;
   const cv=document.createElement('canvas');cv.width=640;cv.height=480;
   const c=cv.getContext('2d',{alpha:false});let frame=0;
   function draw(){
     c.fillStyle='#14233a';c.fillRect(0,0,640,480);
     c.fillStyle='#42e8b4';c.fillRect(frame++%570,100,70,15);
     c.fillStyle='white';c.font='23px sans-serif';c.fillText('Test pattern',260,45);
   }
   draw();const handle=setInterval(draw,1000/30);
   const stream=cv.captureStream(30);
   sim.track=stream.getVideoTracks()[0];
   const cleanup=setInterval(()=>{if(sim.track.readyState==='ended'){clearInterval(handle);clearInterval(cleanup)}},50);
   return stream;
 }});
 for(const name of ['getDisplayMedia','enumerateDevices']){
   Object.defineProperty(media,name,{value:async()=>{sim.denied++;throw Error('Device disabled in test')}});
 }
 // Synthetic landmarks use the same fingertip, PIP and handedness convention
 // as the two hand model. Left palm tilt selects major or minor.
 function pose(side,mask,minor=false){
   const left=side==='Left',x=left?.70:.30,dir=left?1:-1;
   const p=Array.from({length:21},()=>({x,y:.45,z:0}));
   p[0]={x:x-(minor?.095:0),y:.59,z:0};
   for(let j=1;j<=3;j++)p[j]={x:x-dir*(.03+.013*j),y:.58-.026*j,z:0};
   p[4]={x:x-dir*(mask&1?.104:.044),y:.485,z:0};
   for(let k=1;k<=4;k++){
     const raised=!!(mask&(1<<k));
     const fx=x+dir*(k-2.5)*.032;
     const ys=raised?[.444,.386,.329,.273]:[.444,.407,.460,.492];
     for(let j=0;j<4;j++)p[k*4+j+1]={x:fx,y:ys[j]+.007*Math.abs(k-2),z:0};
   }
   return p;
 }
 const hands=mask=>[[pose('Left',mask),pose('Right',2)],[ [{categoryName:'Left'}],[{categoryName:'Right'}] ]];
 const chords={D:hands(2),A:hands(31),G:hands(30),Em:hands(6),badG:hands(15),off:[[],[]]};
 chords.Em[0][0]=pose('Left',6,true);
 // badG uses thumb and three fingers instead of four extended fingers.
 // It sounds the same degree, so checking pitch alone would incorrectly pass.
 // Prepare A after earning the first hold, almost a beat ahead. In the
 // mixed run A is too short, G has the wrong fingers, and final D drops out.
 function choose(beat) {
   if(beat<3.2)return 'D';
   if(beat<6)return perfect || beat<4.55 ? 'A' : 'off';
   if(beat<8)return perfect ? 'G' : 'badG';
   if(beat<11)return 'Em';
   if(beat<12)return 'G';
   return perfect || beat<12.75 ? 'D' : 'off';
 }
 sim.detect=video=>{
   if(video.videoWidth!==640 || video.videoHeight!==480)throw Error('Unexpected video source');
   sim.detections++;
   sim.input=choose(Number(document.getElementById('stage').dataset.beat));
   const [landmarks,handedness]=chords[sim.input];
   return {landmarks,handedness};
 };
 // Observe only the instrument's post-limiter signal. The count-in and
 // metronome connect separately, so a click cannot pass a sound assertion.
 const connect=AudioNode.prototype.connect;
 let meter, buffer;
 AudioNode.prototype.connect=function(...args){
   const result=connect.apply(this,args);
   if(this instanceof WaveShaperNode && args[0]===this.context.destination){
     sim.audio=this.context;
     meter=this.context.createAnalyser();
     buffer=new Float32Array(meter.fftSize);
     connect.call(this,meter);
   }
   return result;
 };
 function rms(){
   if(!meter)return 0;
   meter.getFloatTimeDomainData(buffer);
   let energy=0;
   for(const value of buffer)energy+=value*value;
   return +Math.sqrt(energy/buffer.length).toFixed(5);
 }
 const get=id=>document.getElementById(id);
 document.addEventListener('gesturelab:hands',({detail})=>{
   const s=get('stage').dataset, cue=get('changeCue');
   sim.events.push({
     ts:detail.now,clock:sim.audio?.currentTime,phase:s.phase,
     beat:+s.beat,held:+s.held,matches:+s.matches,prepared:s.prepared==='true',
     cue:get('gsGoal').textContent,input:sim.input,
     pitch:get('chordDisplay').textContent.split(' (')[0],
     voices:detail.played?.frequencies.length||0,rms:rms(),
     name:get('changeName').textContent,then:get('thenName').textContent,
     remaining:+get('changeNumber').textContent,action:get('changeAction').textContent,
     visible:!!cue.offsetWidth && !!get('changePair').offsetWidth,
     state:cue.dataset.state,shape:get('changePair').getAttribute('aria-label')
   });
 });
 sim.summary=()=>({
   calls:sim.calls,denied:sim.denied,detections:sim.detections,events:sim.events.length,
   track:sim.track?.readyState,closed:sim.closed,audio:sim.audio?.state,
   stage:{...get('stage')?.dataset},last:sim.events.at(-1)
 });
}

function validate(samples,final){
  const count=samples.filter(s=>s.phase==='count');
  assert(count.length>5 && Math.min(...count.map(s=>s.beat))<=-3.4,'Missing four-beat count-in');
  assert(count.every(s=>s.matches===0 && s.held===0),'Count-in was scored');
  const played=samples.filter(s=>s.phase==='playing');
  const early=played.filter(s=>s.beat>=2.12 && s.beat<2.9);
  assert(early.some(s=>s.visible && s.state==='soon' && s.remaining===2 &&
    s.name==='A' && s.then==='G' && s.shape.startsWith('A. Left ') && s.action==='Open left hand'),
    'Two-beat hand preview did not anticipate D → A → G');
  const ready=played.filter(s=>s.beat>=3.3 && s.beat<3.92 && s.prepared);
  assert(ready.length>=2 && ready.every(s=>s.input==='A' && s.held>=.7 &&
    s.state==='ready' && s.cue==='D' && s.matches===0 && s.voices===0),
    'Preparing the next hand shape must not trigger an early change or credit');
  assert(ready.some(s=>s.pitch==='D' && s.rms>.001),'D should ring through the hand change');
  const onsets=steps.map((note,i)=>played.find(v=>v.cue===note &&
      v.beat>=starts[i] && v.beat<starts[i]+.38));
  assert(onsets.every(Boolean),'Missing or late chord at a beat boundary');
  const elapsed=onsets.at(-1).clock-onsets[0].clock;
  const bpm=starts.at(-2)*60/elapsed;
  assert(Math.abs(bpm-66)<2.5,'Unexpected performance tempo');
  const attack=played.find(s=>s.beat>=4 && s.pitch==='A' && s.voices===4);
  assert(attack && attack.beat<4.22,'A prepared pose did not sound on its intended beat');
  console.log('Audio clock BPM',bpm.toFixed(2),'Prepared A at beat',ready[0].beat,'Sounded at',attack.beat);
  const rows=steps.map((chord,i)=>{
    const f=played.filter(v=>v.beat>=starts[i]+.12&&v.beat<starts[i+1]-.06);
    assert(f.length>=3,'Missing detector samples on chord '+(i+1));
    const voiced=f.filter(x=>x.voices===4 && x.pitch===chord);
    const inCue=f.filter(x=>x.cue===chord);
    return {chord,start:starts[i],frames:f.length,voiced:voiced.length,cued:inCue.length,
     maxHeld:+Math.max(...f.map(x=>x.held)).toFixed(3),peak:Math.max(...f.map(x=>x.rms)),matches:f[0].matches};
  });
  console.table(rows);
  const expected=perfect?[0,1,2,3,4,5]:[0,1,1,1,2,3];
  assert.deepEqual(rows.map(r=>r.matches),expected,'Cumulative match count at each change');
  assert.equal(final,perfect?6:3,'End of song match count');
  rows.forEach((r,i)=>{
    assert(r.cued>r.frames*.8,'Wrong target at beat '+r.start);
    if(perfect||[0,3,4].includes(i)) {
      assert(r.maxHeld>.68,'Held pose did not register '+r.chord);
      assert(r.peak>.003,'No sound '+r.chord);
      assert(r.voiced>r.frames*.45,'Missing real voiced chord '+r.chord);
    }
  });
  if(!perfect){
    assert(rows[1].voiced>1,'The brief A must have really sounded');
    assert(rows[1].maxHeld<.50,'Brief input over-credited');
    assert(rows[2].maxHeld<.18,'Pitch alone earned a chord');
    assert(rows[5].maxHeld<.38,'Missing hands were counted as a hold');
  }
}
(async()=>{
 const b=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'chrome',headless:true,args:['--mute-audio','--use-fake-device-for-media-stream','--no-proxy-server','--disable-background-networking','--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost, EXCLUDE 127.0.0.1']});
 try{
 const context=await b.newContext({permissions:[],serviceWorkers:'block',viewport:{width,height:840},isMobile:width<700,hasTouch:width<700,reducedMotion:'reduce'});
 const errors=[],blocked=[];let modules=0;
 await context.route('**/*',async route=>{
   const u=new URL(route.request().url());
   if(u.hostname==='cdn.jsdelivr.net'&&u.pathname.endsWith('/vision_bundle.mjs')){
     modules++;
     return route.fulfill({status:200,contentType:'text/javascript',headers:{'Access-Control-Allow-Origin':'*'},body:detector});
   }
   if((u.origin===url.origin && u.protocol===url.protocol)||['blob:','data:'].includes(u.protocol))return route.continue();
   blocked.push(u.origin);return route.abort();
 });
 await context.routeWebSocket('**/*',ws=>ws.close());
 await context.addInitScript(fakeCamera,{perfect});
 const page=await context.newPage();page.setDefaultTimeout(9000);
 page.on('pageerror',e=>errors.push(String(e.message).slice(0,240)));
 page.on('console',e=>{if(e.type()==='error')console.log('console',e.text().slice(0,180))});
 try{
   await page.goto(url.href);
   await page.waitForSelector('#instrument:not([inert]) #audioToggle');
   const state=()=>page.evaluate(()=>fakeHands.summary());
   const history=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('gesture-music-lab.studio.v1.projects.v2')));
   assert.equal((await state()).calls,0,'Camera started without user action');
   assert.equal((await state()).stage.performanceMode,'guided');
   assert.equal((await history()).opened[0].song.id,'blue-hour');
   assert.equal((await history()).played.length,0,'Opening a stage was counted as a performance');
   await page.waitForSelector('#coachNext[data-step=sound]');
   await page.click('#audioToggle');
   await page.waitForSelector('#stage[data-audio=running]');
   await page.waitForSelector('#coachNext[data-step=pads]');
   assert.equal((await state()).calls,0,'Sound action unexpectedly requested a camera');
   assert.equal((await history()).played.length,0,'Enabling audio was counted as a performance');
   await page.click('#cameraToggle');
   await page.waitForSelector('#stage[data-tracking-ready=true][data-camera=live][data-audio=running]');
   await page.waitForFunction(()=>fakeHands.events.some(s=>s.voices===4 && s.pitch==='D'));
   await page.click('#coachNext[data-step=continue]');
   assert.equal((await history()).played[0].song.id,'blue-hour');
   await page.waitForSelector('#stage[data-phase=count]');
   // Keep receiving real video frames while the beat clock is paused.
   await page.click('#gsClock');
   await page.waitForSelector('#stage[data-phase=paused]');
   const paused=await state();
   await page.waitForFunction(n=>fakeHands.events.length>=n+6,paused.events);
   assert.equal((await state()).stage.beat,paused.stage.beat,'Pause should freeze the beat clock');
   await page.click('#gsClock');
   await page.waitForSelector('#stage[data-phase=count]');
   await page.waitForSelector('#stage[data-phase=done]',{timeout:32000});
   const info=await state();
   validate(await page.evaluate(()=>fakeHands.events),Number(info.stage.matches));
   assert.equal(info.calls,1);
   assert.equal(info.denied,0);
   assert.equal(modules,1);
   assert.equal(info.audio,'running');
   await page.click('#leave-performance');
   await page.waitForSelector('body[data-page=explore]');
   await page.waitForFunction(()=>fakeHands.track.readyState==='ended' &&
      fakeHands.closed===1 && fakeHands.audio.state==='closed');
   const released=await state();
   // Re-enter without permission. Old callbacks must not run against the new stage.
   await page.goto(url.href);
   await page.waitForSelector('#instrument:not([inert]) #audioToggle');
   const again=await state();
   assert.equal(again.detections,released.detections,'Detector ran after stage disposal');
   assert.equal(again.events,released.events,'Stale gesture listener');
   assert.equal(again.calls,1,'Camera re-opened automatically');
   assert.equal(again.stage.camera,'off');
   assert.equal(again.stage.phase,'ready');
   assert.equal(again.stage.matches,'0');
   assert.equal(await page.isVisible('#stageCoach'),false,'Returning player saw onboarding again');
   assert.deepEqual(errors,[]);
   assert.deepEqual(blocked,[]);
   console.log('PASS',perfect?'full holds':'mixed holds',info.detections,
      'synthetic frames, detector released, stream and audio context closed');
 }catch(error){
   console.error('FAIL',errors,blocked,await page.evaluate(()=>window.fakeHands?.summary()));
   throw error;
 }
 }finally{await b.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
