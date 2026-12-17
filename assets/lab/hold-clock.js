// All positions and durations are in musical beats. Only observed intervals
// count towards a hold. Crossing a barline never supplies a match by itself.
export function holdClock(arrangement,rate=1){
  const steps=arrangement?.steps;
  if(!steps?.length || !arrangement.bpm || !steps.every(s=>s.beats>0))return null;
  let length=0;
  const bars=steps.map(step=>{
    const start=length;
    length+=step.beats;
    return {step,start,end:length};
  });
  const bpm=()=>arrangement.bpm*rate;
  let phase,index,beat,anchor,from,credit,source,validUntil,combo,best,matches,hands,pads,results,input;
  function reset(){
    index=matches=combo=best=hands=pads=credit=0;
    phase="ready";beat=0;anchor=0;from=0;validUntil=-Infinity;
    input=null;source=null;results=[];
  }
  reset();
  const running=()=>phase==="count"||phase==="playing";
  function snapshot(){
    const bar=bars[index],step=bar?.step;
    const within=bar?Math.max(0,beat-bar.start):0,beats=step?.beats||0;
    return {phase,index,total:bars.length,step,next:bars[index+1]?.step,
      beat,within,beats,remaining:Math.max(0,beats-within),bpm:bpm(),
      held:beats?Math.min(1,credit/beats):0,matching:beat<validUntil&&phase==="playing",
      countIn:Math.min(4,Math.max(0,Math.ceil(-beat))),combo,best,matches,hands,pads,
      results,source,fraction:Math.max(0,beat)/length};
  }
  function finishBar(){
    const bar=bars[index],ratio=Math.min(1,credit/bar.step.beats);
    const passed=ratio>=.70-1e-7;
    if(passed){
      if(source==="hand")hands++;else pads++;
      matches++;combo++;best=Math.max(best,combo);
    }else combo=0;
    results.push({ratio,passed,source});
    index++;credit=0;validUntil=-Infinity;input=null;source=null;
    if(index===bars.length)phase="done";
  }
  function read(time){
    if(running()){
      const position=Math.min(length,Math.max(beat,from+(time-anchor)*bpm()/60));
      if(position>=0)phase="playing";
      // Even if the UI stalls across a boundary, credit stops at that
      // boundary and the next gesture has to be recognised afresh.
      while(beat<position&&bars[index]){
        const bar=bars[index],until=Math.min(position,bar.end);
        if(input)credit+=Math.max(0,Math.min(validUntil,until)-Math.max(bar.start,beat));
        beat=until;
        if(beat>=bar.end)finishBar();
      }
    }
    return snapshot();
  }
  function observe(time,kind,correct){
    read(time);
    if(phase!=="playing")return;
    if(correct){
      // One take can switch input methods, but pad time and hand time
      // cannot be combined to make a single hand-gesture achievement.
      if(source&&source!==kind)credit=0;
      source=input=kind;
      // Extrapolate at most a few camera frames, never a whole held note.
      validUntil=kind==="hand"?beat+Math.min(.12*bpm()/60,bars[index].step.beats*.3):bars[index].end;
    }else if(input===kind){
      input=null;validUntil=-Infinity;
    }
  }
  return {
    bars,length,read,snapshot,reset,observe,
    get running(){return running();},
    get rate(){return rate;},
    setRate(value){if(!running()&&value>0&&Number.isFinite(value))rate=value;},
    start(time){
      if(running())return;
      if(phase==="done")reset();
      if(phase==="ready")beat=-4;
      from=beat;anchor=time;
      phase=beat<0?"count":"playing";
    },
    pause(time){
      if(!running())return;
      read(time);input=null;validUntil=-Infinity;
      if(phase!=="done")phase="paused";
    }
  };
}

// Schedule clicks in the instrument's audio context. The cue is sent to
// the player alone, keeping the take free of metronome sounds.
export function createPulse(ctx,clock,isOn,origin){
  const bus=ctx.createGain();bus.connect(ctx.destination);
  const s=clock.snapshot(),beatTime=60/s.bpm;
  const changes=new Set(clock.bars.map(bar=>bar.start));
  const events=new Set(changes);
  for(let i=-4;i<clock.length;i++)events.add(i);
  const list=[...events].sort((a,b)=>a-b).filter(b=>b>=s.beat-1e-6);
  let queued=0;
  function schedule(){
    while(queued<list.length){
      const b=list[queued],t=origin+(b-s.beat)*beatTime;
      if(t>ctx.currentTime+.13)break;
      queued++;
      if((!isOn()&&b>=0)||t<ctx.currentTime-.032)continue;
      // A rising pair of clicks cues the upcoming change. Accents remain
      // on the true boundaries, including half-beat changes.
      const freq=b<0?(b===-4?1120:795):changes.has(b)?1270:
        (changes.has(b+.5)||changes.has(b+1))?1080:(changes.has(b+1.5)||changes.has(b+2))?900:760;
      const osc=ctx.createOscillator(),env=ctx.createGain(),start=Math.max(t,ctx.currentTime);
      osc.frequency.setValueAtTime(freq,start);
      osc.frequency.exponentialRampToValueAtTime(freq*.61,start+.044);
      env.gain.setValueAtTime(.0001,start);
      env.gain.linearRampToValueAtTime(b<0?.08:changes.has(b)?.074:.043,start+.002);
      env.gain.exponentialRampToValueAtTime(.0001,start+.075);
      osc.connect(env);env.connect(bus);
      osc.start(start);osc.stop(start+.08);
      osc.onended=()=>{osc.disconnect();env.disconnect();};
    }
  }
  schedule();
  const timer=setInterval(schedule,32);
  return {origin,stop(){
    clearInterval(timer);
    bus.gain.setTargetAtTime(0,ctx.currentTime,.004);
    setTimeout(()=>bus.disconnect(),48);
  }};
}
