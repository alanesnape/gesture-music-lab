import { choices,pitchName } from "./harmony.js";
import { icon } from "./icons.js?v=studio-ui1";
const keys="ASDFGH";
// Steps away from the held key. The upper three keys answer downwards.
// Rests let the accompaniment come through between phrases.
const phrases={
  "blue-hour":[2,1,0,1,3,2,null,0],
  "sunroom":[1,2,1,3,null,0],
  "sunday-coffee":[1,2,null,1,3,2,1,0],
  "night-drive":[0,2,0,3,0,2,1,0],
  "after-rain":[2,null,1,0,null,0],
  "tidal-glass":[1,null,3,null,2,1,null,0],
  "paper-moons":[2,1,2,3,1,0],
  "electric-bloom":[1,3,2,1,null,3,1,0],
  "first-light":[1,3,null,2,1,0,null,1],
  "citrus-club":[null,2,1,null,3,0,1,2],
  "rose-window":[2,null,3,2,null,1],
  "cloud-drift":[null,2,null,1,null,null,3,null],
  "neon-steps":[3,0,1,3,null,2,0,2],
  "slow-orbit":[null,3,2,null,1,0,null,1,null,3,2,null,null,0],
  "velvet-room":[2,3,null,1,2,null,0,1],
  "ember-train":[1,2,0,3,2,1],
  "snow-globe":[null,1,3,null,2,0],
  "palm-radio":[2,null,1,3,null,1,2,0],
  "tape-loop":[null,1,2,null,2,1,null,3],
  "sandcastle":[3,1,null,2,1,null]
};
export function jamView(score) {
  if(!score.steps[0]?.colour)return "";
  const steps=score.steps;
  return `<section class="improv" aria-label="Improvise over the arrangement">
    <div class="jam-head">
      <div class="jam-heading"><h2>Play along</h2><span class="jam-current"></span></div>
      <div class="jam-tools">
        <button type="button" data-hold aria-pressed="false" title="Repeat the current chord" aria-label="Lock current chord">${icon("RotateCcw",16)}<span>Lock</span></button>
        <button type="button" data-jam-play aria-pressed="false">${icon("Play",16)}<span>Loop</span></button>
      </div>
    </div>
    <p class="jam-help"><span class="jam-desktop">Use A S D F G H or slide across the keys.</span><span class="jam-mobile">Tap or slide to play.</span> Hold a key for a melody that follows the chords.</p>
    <div class="jam-chords" style="--columns:${steps.length>6?Math.ceil(steps.length/2):steps.length}" role="group" aria-label="Jump to a chord">
      ${steps.map((s,i)=>`<button type="button" data-jump="${i}" aria-label="Play ${s.colour.label}, chord ${i+1}"><span>${s.colour.label}</span><i></i></button>`).join("")}
    </div>
    <div class="melody" role="group" aria-label="Melody keys">
      ${[...keys].map((k,i)=>`<button type="button" data-melody="${i}" aria-keyshortcuts="${k}"><i></i><b></b><kbd>${k}</kbd></button>`).join("")}
    </div>
  </section>`;
}
export function mountJam(root,score,prefs,player,signal){
  if(!root)return null;
  const buttons=[...root.querySelectorAll("[data-melody]")],rail=root.querySelector(".jam-chords");
  const loop=root.querySelector("[data-jam-play]"),holdBtn=root.querySelector("[data-hold]");
  const chords=[...rail.children],steps=score.steps;
  let index=0,notes=[],hold=false,riff=null,pending=null;
  const phrase=phrases[steps[0].colour.id];
  const pointers=new Map(),flashes=new Map();
  function running(){return player.active==="jam";}
  function display(i,on,joined){
    index=i;
    const s=steps[index];
    notes=choices(s);
    const current=root.querySelector(".jam-current");
    current.textContent=s.colour.label;
    current.title=s.colour.tones.join(" · ");
    for(const [j,b] of buttons.entries()){
      const n=notes[j],name=pitchName(n,s.colour);
      b.querySelector("b").textContent=name;
      b.setAttribute("aria-label","Play "+name+" "+(Math.floor(n/12)-1)+", key "+keys[j]);
    }
    for(const [j,b] of chords.entries()){
      if(j===index)b.setAttribute("aria-current","step");else b.removeAttribute("aria-current");
      if(joined)continue;
      const bar=b.querySelector("i");
      bar.getAnimations().forEach(a=>a.cancel());
      if(j===index&&on&&!matchMedia("(prefers-reduced-motion: reduce)").matches)
        bar.animate([{transform:"scaleX(0)"},{transform:"scaleX(1)"}],{duration:s.durationMs/prefs.rate,fill:"forwards"});
    }
    if(on && rail.scrollWidth>rail.clientWidth){
      const button=chords[index];
      if(button.offsetLeft<rail.scrollLeft || button.offsetLeft+button.offsetWidth>rail.scrollLeft+rail.clientWidth)
        rail.scrollLeft=button.offsetLeft-(rail.clientWidth-button.offsetWidth)/2;
    }
    const active=on&&running();
    loop.setAttribute("aria-pressed",String(active));
    loop.innerHTML=active?icon("Square",16)+"<span>Stop</span>":icon("Play",16)+"<span>Loop</span>";
    root.classList.toggle("playing",!!on);
  }
  function start(i){
    const wanted=hold;
    pending=player.play("jam",steps,prefs.tone,prefs.rate,{loop:true,restart:true,index:i,hold:wanted});
    hold=wanted;holdBtn.setAttribute("aria-pressed",String(hold));
    return pending;
  }
  function accompany(){
    if(!running()&&!player.join())start(index);
    return pending;
  }
  function flash(i){
    const b=buttons[i];
    clearTimeout(flashes.get(i));
    b.classList.add("pressed");
    flashes.set(i,setTimeout(()=>b.classList.remove("pressed"),200));
  }
  function playNote(i,strength,delay=0){
    if(signal.aborted||!running()||!root.isConnected)return;
    flash(i);
    player.hit(notes[i],strength,(i-2.5)*.12,delay);
  }
  function release(owner){
    if(!riff||(owner!==undefined&&riff.owner!==owner))return;
    clearTimeout(riff.timer);
    buttons[riff.key].classList.remove("held");
    riff=null;
  }
  // Only the last held finger starts a phrase. Other fingers can still
  // sound together. Fetch the current voicing on every eighth note.
  function press(owner,i,strength=1,from=i){
    const ready=accompany();
    release();
    const held=owner==null?null:{owner,key:i};
    riff=held;
    let position=0;
    const direction=i<3?1:-1;
    function repeat(){
      if(!held||riff!==held||!running()||signal.aborted)return;
      buttons[i].classList.add("held");
      const offset=phrase[position++%phrase.length];
      if(offset!==null)playNote(i+direction*offset,strength*(position%2?.66:.84));
      held.timer=setTimeout(repeat,player.waitPulse(.08));
    }
    Promise.resolve(ready).then(()=>{
      if(pending!==ready||!running()||signal.aborted)return;
      const n=Math.abs(i-from),dir=Math.sign(i-from);
      for(let k=1;k<n;k++)playNote(from+k*dir,strength*.83,(k-1)*.026);
      playNote(i,strength,Math.max(0,n-1)*.026);
      if(held&&riff===held)held.timer=setTimeout(repeat,player.waitPulse(.32));
    });
  }
  function move(e){
    const key=document.elementFromPoint(e.clientX,e.clientY)?.closest("[data-melody]");
    if(!key||!root.contains(key))return;
    const i=+key.dataset.melody,prev=pointers.get(e.pointerId);
    if(prev===i)return;
    pointers.set(e.pointerId,i);
    const box=key.getBoundingClientRect();
    const force=.74+.44*Math.max(0,Math.min(1,1-(e.clientY-box.top)/box.height));
    const sameRow=prev!=null && buttons[prev].offsetTop===key.offsetTop;
    press(e.pointerId,i,force,sameRow?prev:i);
  }
  const rack=root.querySelector(".melody");
  rack.onpointerdown=e=>{
    if(e.button!==0)return;
    rack.setPointerCapture(e.pointerId);pointers.set(e.pointerId,null);move(e);
  };
  rack.onpointermove=e=>{if(pointers.has(e.pointerId))move(e);};
  rack.onpointerup=rack.onpointercancel=rack.onlostpointercapture=e=>{
    pointers.delete(e.pointerId);release(e.pointerId);
  };
  for(const [i,b] of buttons.entries())b.onclick=e=>{if(!e.detail)press(null,i);};
  loop.onclick=()=>running()?player.stop():accompany();
  holdBtn.onclick=()=>{
    hold=!hold;
    holdBtn.setAttribute("aria-pressed",String(hold));
    accompany();player.setHold(hold);
  };
  for(const [i,b] of chords.entries())b.onclick=()=>start(i);
  document.addEventListener("keydown",e=>{
    if(e.repeat||e.metaKey||e.ctrlKey||e.altKey||e.isComposing||document.querySelector("dialog[open]")||
       e.target.closest?.("input,select,textarea,[contenteditable=true]"))return;
    const i=keys.indexOf(e.key.toUpperCase());
    if(i!==-1&&e.key.length===1){e.preventDefault();press(keys[i],i);}
    if(e.key==="Escape"&&running())player.stop();
  },{signal});
  document.addEventListener("keyup",e=>release(e.key.toUpperCase()),{signal});
  window.addEventListener("blur",()=>{release();pointers.clear();},{signal});
  signal.addEventListener("abort",()=>{release();for(const id of flashes.values())clearTimeout(id);pointers.clear();},{once:true});
  display(0,false);
  let previous=null;
  return (key,step)=>{
    if(signal.aborted||!root.isConnected)return;
    const joined=key==="jam"&&previous&&previous!=="jam";
    previous=key;
    if(!key){
      pending=null;release();hold=false;holdBtn.setAttribute("aria-pressed","false");
      display(index,false);return;
    }
    if(step?.colour?.id===steps[0].colour.id && !key.startsWith("compare"))display(step.index,true,joined);
  };
}
