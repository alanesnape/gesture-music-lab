// The rail uses one horizontal unit per beat. All chord lengths, including
// half beats, come from the same score as the gesture detector.
const inks=["#96caff","#cfb0ff","#8ae7ed","#ffbad3","#ffdb96","#a9eccd"];
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
export const spanText=n=>n+(n===1?" beat":" beats");
const seconds=(n,bpm)=>(60*n/bpm).toFixed(1)+"s";
export function holdMarkup(){
  return `<section id="gsRhythm" hidden aria-label="Chord timing">
    <div class="hold-status"><strong id="holdCue" role="status"></strong>
      <span id="holdTime"></span><span id="holdCombo"></span>
    </div>
    <canvas id="holdRail" role="img" aria-label="Chord durations and playhead"></canvas>
    <div class="hold-foot">
      <span id="holdCredit" hidden></span><div id="holdMarks" aria-hidden="true"></div>
      <span id="holdMessage"></span>
    </div>
  </section>`;
}
export function holdOptions(){
  return `<div id="holdControls" hidden>
    <label title="Tempo"><select aria-label="Performance speed" id="holdSpeed">
     ${[.5,.75,1,1.25,1.5].map(r=>`<option value="${r}">${r}×</option>`).join("")}
    </select></label>
    <button type="button" id="holdClick" aria-label="Metronome" title="Metronome" aria-pressed="true"><svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round"><path d="M10 3h4l4.7 17H5.3L10 3Z M12 15l8-11M9.5 15h5"/></svg></button>
  </div>`;
}
function text(node,content){if(node.textContent!==content)node.textContent=content;}
function roundBox(c,x,y,w,h,r,color){
  c.fillStyle=color;c.beginPath();c.roundRect(x,y,w,h,r);c.fill();
}
function timeline(c,w,h,s,bars,still){
  c.clearRect(0,0,w,h);
  const compact=w<485;
  const perBeat=clamp(w/(compact?6.3:9.4),38,107);
  const cursor=w*(compact?.17:.16),finished=s.phase==="done";
  const here=finished?bars.at(-1):bars[s.index];
  // For reduced motion, pin the current block and move only the line.
  const station=still||finished;
  const unit=station?Math.min(perBeat,(w*.71)/Math.max(1,here.step.beats)):perBeat;
  const position=station?(finished?bars.at(-1).end-w*.85/unit:here.start-cursor/unit):
    s.beat-cursor/unit;
  const xAt=beat=>(beat-position)*unit;
  const marker=station?xAt(Math.max(0,s.beat)):cursor;
  const y=9,height=h-17;
  c.save();c.beginPath();c.roundRect(0,0,w,h,10);c.clip();
  if(s.beat<0){
    for(let n=-4;n<0;n++){
      const x=xAt(n);
      if(x<0)continue;
      c.fillStyle=n===-s.countIn?"#fff":"#8899bf";
      c.beginPath();c.arc(x,y+height*.5,n===-s.countIn?4.5:3,0,Math.PI*2);c.fill();
    }
  }
  for(const [i,bar] of bars.entries()){
    const left=xAt(bar.start)+2,width=(bar.end-bar.start)*unit-4;
    if(left>w||left+width<0)continue;
    const active=i===s.index,prev=i<s.index;
    const ink=prev?(s.results[i]?.passed?"#81f4d2":"#abafc7"):active&&s.matching?"#81f4d2":inks[i%inks.length];
    c.globalAlpha=prev?.60:active?1:.84;
    roundBox(c,left,y,width,height,9,ink);
    if(active && s.within>0){
      c.save();c.beginPath();c.roundRect(left,y,width,height,9);c.clip();
      c.fillStyle="#16244343";c.fillRect(left,y,s.within*unit,height);c.restore();
    }
    for(let b=1;b<bar.step.beats;b++){
      c.fillStyle="#0e25423d";c.fillRect(left+b*unit-2,y+.5,1,height-1);
    }
    c.fillStyle="#0b1932";c.textBaseline="middle";
    const head=bar.step.chord;
    const available=width-8;
    let label=width>(head.length*9+83)?head+"   "+spanText(bar.step.beats):head;
    c.font="650 "+(compact?14:16)+"px -apple-system, BlinkMacSystemFont, sans-serif";
    c.textAlign="center";
    const start=Math.max(0,left),end=Math.min(left+width,w);
    const visible=end-start;
    if(visible<c.measureText(label).width+12)label=head;
    if(visible>c.measureText(label).width+7){
      c.fillText(label,(start+end)*.5,y+height*.51,available);
    }
    c.globalAlpha=1;
  }
  const head=s.matching?"#98ffdd":"#ffffff";
  c.shadowColor=head;c.shadowBlur=6;
  roundBox(c,marker-1.5,2,3,h-4,1.5,head);
  c.shadowBlur=0;
  c.fillStyle=head;c.beginPath();c.moveTo(marker-5,0);c.lineTo(marker+5,0);c.lineTo(marker,7);c.fill();
  c.restore();
}

export function bindHoldView(station,clock,signal){
  const $=id=>station.querySelector("#"+id),stage=$("stage");
  const canvas=$("holdRail"),c=canvas.getContext("2d"),still=matchMedia("(prefers-reduced-motion:reduce)");
  const cue=$("holdCue"),time=$("holdTime"),combo=$("holdCombo"),foot=$("holdMessage"),marks=$("holdMarks");
  const panel=$("gsRhythm"),controls=$("holdControls"),speed=$("holdSpeed");
  const press=$("holdPad"),credit=$("holdCredit");
  let current,tag="",w=0,h=0;
  const draw=()=>{if(w&&h&&current)timeline(c,w,h,current,clock.bars,still.matches);};
  function resize(){
    w=canvas.clientWidth;h=canvas.clientHeight;
    if(!w||!h)return;
    const ratio=Math.min(2,devicePixelRatio||1);
    canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio);c.setTransform(ratio,0,0,ratio,0,0);draw();
  }
  const monitor=new ResizeObserver(resize);monitor.observe(canvas);
  signal.addEventListener("abort",()=>monitor.disconnect(),{once:true});
  canvas.setAttribute("aria-label",clock.bars.map(b=>b.step.chord+" for "+spanText(b.step.beats)).join(", "));
  function hide(){
    current=null;
    panel.hidden=controls.hidden=press.hidden=true;
    for(const key of ["phase","beat","held","matches","matching","prepare"])delete stage.dataset[key];
  }
  function show(s){
    current=s;
    panel.hidden=controls.hidden=false;
    const {step,next,phase,bpm,beats,within}=s;
    const timed=phase==="playing",done=phase==="done";
    const preparing=timed && s.remaining<=2;
    const camera=stage.dataset.camera==="live"||stage.dataset.camera==="requesting";
    stage.dataset.phase=phase;stage.dataset.beat=s.beat.toFixed(4);
    stage.dataset.held=s.held.toFixed(4);stage.dataset.matches=String(s.matches);
    stage.dataset.matching=String(s.matching);stage.dataset.prepare=String(preparing);
    speed.disabled=clock.running;
    press.hidden=camera||!(timed||phase==="count");
    if(!press.hidden)text(press,"Hold "+step.chord);
    credit.hidden=!timed;
    if(timed){
      text(credit,"Held "+Math.floor(s.held*100+.0001)+"%");
      credit.dataset.pass=String(s.held>=.7);
    }
    let main="",duration="",message="",counter="Combo "+s.combo;
    if(done){
      main=s.matches===s.total?"Full combo":"Finished";
      duration=s.matches+" / "+s.total+" held";
      counter="Best "+s.best;
      const details=[];
      if(s.hands)details.push(s.hands+" by hand");
      if(s.pads)details.push(s.pads+" on pads");
      const retry=s.results.findIndex(r=>!r.passed);
      if(retry>=0)details.push("Practise "+clock.bars[retry].step.chord+" for "+spanText(clock.bars[retry].step.beats));
      message=details.join(" · ")||"Try again at a slower speed.";
    }else{
      const goal=step.chord,full=spanText(beats);
      const actual=(bpm%1?bpm.toFixed(1):bpm)+" BPM";
      if(phase==="ready"){
        main="Hold "+goal;duration=full+" · "+seconds(beats,bpm);counter=actual;
        message=camera?"Four clicks to start. Change at the line.":"Match both hands. Change at the line.";
      }else if(phase==="count"){
        main="Get ready · "+s.countIn;duration=goal+" · "+full;counter=actual;
        message=camera?"Get both hands ready for "+goal+".":"Hold the button or Space for "+goal+".";
      }else if(phase==="paused"){
        main="Paused";duration=s.beat<0?"Count-in · "+s.countIn:goal+" · "+seconds(s.remaining,bpm)+" left";counter=actual;
        message="Change speed or resume from here.";
      }else{
        main=(s.matching?"Hold ":s.held>=.7?"Held ":"Play ")+goal;
        duration="Beat "+Math.min(Math.floor(within)+1,Math.ceil(beats))+" of "+beats;
        if(beats%1)duration=within>=Math.floor(beats)?"Last ½ beat":spanText(beats)+" total";
        if(s.prepared)message=next.chord+" ready · "+seconds(s.remaining,bpm);
        else if(preparing||s.held>=.7&&!s.matching)message=next?(s.held>=.7?"Set ":"Next ")+next.chord+" · "+seconds(s.remaining,bpm):"Finish in "+seconds(s.remaining,bpm);
        else if(s.source&&!s.matching&&s.held<.7)message="Keep holding "+goal+" · "+seconds(s.remaining,bpm)+" left";
        else message=seconds(s.remaining,bpm)+" left"+(next?" · Next "+next.chord:" · Last chord");
      }
    }
    if(timed&&s.held>=.7)main="✓ "+main;
    text(cue,main);text(time,duration);text(foot,message);text(combo,counter);
    const slots=phase==="count"?4:beats;
    const key=[s.index,slots].join("-");
    if(tag!==key){
      tag=key;
      marks.replaceChildren(...Array.from({length:Math.ceil(slots)},(_,i)=>{
        const m=document.createElement("i");m.style.flex=String(Math.min(slots-i,1));return m;
      }));
    }
    const fill=phase==="count"?4+s.beat:within;
    for(const [i,m] of [...marks.children].entries()){
      m.style.setProperty("--fraction",clamp((fill-i)/Math.min(slots-i,1),0,1).toFixed(3));
      m.classList.toggle("pulsing",fill>=i && fill<i+1);
    }
    draw();
  }
  return {show,hide};
}
