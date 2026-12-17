// The audio clock drives the arrangement. UI callbacks only highlight the
// current chord, and a short lookahead keeps the next attack on the beat.
import { InstrumentAudio } from "../../src/engine/audio/index.js";
import { outputStage } from "../../src/engine/audio/mixer.js";
import { Sequencer } from "../../src/engine/sequencer/index.js";
import { presetFor } from "./score.js";
import { ensemble } from "./ensemble.js";
export function createPreview(update,fail,{
  makeAudio = () => new InstrumentAudio(), page = globalThis.document,
  schedule = globalThis.setInterval.bind(globalThis), clear = globalThis.clearInterval.bind(globalThis),
} = {}) {
  // The V2 melody, rhythm section and solo keys share the limiter from the
  // new audio engine. Chord-only scores use InstrumentAudio and its sequencer.
  let room=null, volumeNode=null, audio=null, sequence=null;
  const context=()=>audio?.context ?? room;
  const now=()=>audio?.currentTime ?? room?.currentTime ?? 0;
  let generation=0, active=null, band=null, hold=false, idle=0;
  let paused=false, toggleId=0, volume=1, gain=.36;
  let current=0, future=0, takeOver=null, startBeat=0, pulse=.4, voice="", recent=[];
  // Keep callbacks in audio time. Suspending the context freezes scheduled
  // notes, but by itself would leave the UI and lookahead timers running.
  const jobs=new Set();
  function arm(job){
    job.timer=setTimeout(()=>{
      if(paused || !jobs.delete(job))return;
      job.invoke();
    },Math.max(1,(job.at-now())*1000));
  }
  function at(time,invoke){
    const job={at:time,invoke};
    jobs.add(job);
    arm(job);
  }
  async function togglePause(){
    const ctx=context();
    if(!active?.startsWith("preview:") || !ctx)return;
    const change=++toggleId;
    paused=!paused;
    for(const job of jobs)clearTimeout(job.timer);
    update(active);
    try{
      if(paused)await ctx.suspend();
      else {
        await ctx.resume();
        if(change===toggleId)for(const job of jobs)arm(job);
      }
    }catch{if(change===toggleId)unavailable();}
  }
  function stop() {
    generation++;toggleId++;paused=false;
    clearTimeout(idle);
    for(const job of jobs)clearTimeout(job.timer);
    jobs.clear();
    band?.stop();recent=[];
    sequence?.dispose();
    sequence=null;
    audio?.dispose().catch(()=>{});
    audio=null;
    const previous=active;
    active=null;hold=false;takeOver=null;future=0;
    if(room)idle=setTimeout(closeRoom,650);
    if(previous)update(null);
  }
  function closeRoom(){
    clearTimeout(idle);
    if(room)void room.close().catch(()=>{});
    room=volumeNode=band=null;
  }
  function release(){
    stop();
    closeRoom();
  }
  function prepareBand(){
    clearTimeout(idle);
    if(!room){
      room=new AudioContext();
      volumeNode=room.createGain();
      volumeNode.gain.value=0;
      volumeNode.connect(outputStage(room).limiter);
      band=ensemble(room,volumeNode);
    }
    return room;
  }
  function applyVolume(){
    const value=gain*(active?.startsWith("preview:")?volume:1);
    if(audio)audio.dispatch({type:"control",name:"volume",value});
    else volumeNode?.gain.setTargetAtTime(value,now(),.012);
  }
  function unavailable(){
    stop();fail("Couldn’t play audio. Check your sound settings and try again.");
  }
  // Limit ringing notes during glissandi but keep a little overlap. A sweep
  // can schedule several different notes in a single pointer event.
  function hit(midi,velocity,pan,delay=0){
    if(active!=="jam"||!band)return;
    const start=now(),t=start+delay;
    recent=recent.filter(x=>start-x.at<1.72);
    const last=recent.at(-1);
    if(last && Math.abs(t-last.at)<.018 && midi===last.pitch)return;
    for(const x of recent)if(x.pitch===midi || t-x.at>.9)x.part.cut(t,.09);
    while(recent.length>=4)recent.shift().part.cut(t,.07);
    const level=velocity*(last && t-last.at<.095?.74:1);
    recent.push({at:t,pitch:midi,part:band.solo(midi,level,pan,t,voice)});
  }
  function waitPulse(min){
    const start=now();
    const beat=2*pulse;
    const target=start+min;
    const down=startBeat+Math.floor((target-startBeat)/beat)*beat;
    const upbeat=down+beat*(voice==="sunday-coffee"?2/3:.5);
    return ((upbeat>=target?upbeat:down+beat)-start)*1000;
  }
  async function playChords(run,key,steps,tone,rate,opts){
    closeRoom();
    const graph=audio=makeAudio();
    if(!graph.setPreset(presetFor(tone)))throw Error("Sound unavailable");
    gain=.72;
    await graph.start();
    if(run!==generation)return;
    if(page?.hidden)return stop();
    if(graph.context.state!=="running")return unavailable();
    applyVolume();
    let last,cycle;
    function highlight(){
      const point=sequence.position;
      if(!point)return stop();
      if(point.index===last && point.cycle===cycle)return;
      cycle=point.cycle;
      last=current=point.index;
      startBeat=now()-point.beat;
      future=startBeat+point.beats;
      update(key,steps[current],current+1,steps.length);
    }
    sequence=new Sequencer({
      bpm:60, clock:()=>graph.currentTime,
      send:event=>graph.dispatch(event),
      release:(source,at)=>graph.releaseSource(source,at),
      setInterval:(pump,ms)=>schedule(()=>{
        if(paused || run!==generation)return;
        try{pump();highlight();}catch{unavailable();}
      },ms),
      clearInterval:clear,
    });
    sequence.play(steps.map(({notes,durationMs})=>({
      notes,beats:durationMs/(rate*1000),
    })),{loop:!!opts.loop});
    highlight();
  }
  async function play(key,steps,tone,rate=1,opts={}){
    const same=active===key;
    stop();
    if((same&&!opts.restart)||!steps.length||page?.hidden)return;
    const run=generation;
    active=key;current=opts.index||0;hold=!!opts.hold;
    try{
      if(!steps[0].colour)return await playChords(run,key,steps,tone,rate,opts);
      const ctx=prepareBand();
      await ctx.resume();
      if(run!==generation)return;
      if(page?.hidden){stop();return;}
      if(ctx.state!=="running")throw Error("Audio unavailable");
      let i=current,when=ctx.currentTime+.009;
      let loop=!!opts.loop;
      voice=steps[0].colour?.id;
      gain=.36;
      applyVolume();
      // Take over the written melody without replaying the current chord.
      if(steps.length>1 && !key.startsWith("compare") && !key.startsWith("preview:"))takeOver=()=>{
        if(run!==generation)return false;
        loop=true;active="jam";band.dropLead();
        update(active,steps[current],current+1,steps.length);
        return true;
      };
      function schedule(){
        if(run!==generation)return;
        if(i===steps.length) {
          if(loop)i=0;
          else {
            takeOver=null;
            at(when+.43,stop);
            return;
          }
        }
        const step=steps[i],length=step.durationMs/rate/1000;
        const idx=i;
        if(when<ctx.currentTime-.08)when=ctx.currentTime+.005;
        const onset=when;
        band.chord(step,tone,onset,length,{solo:active==="jam",level:active==="jam"?.85:1});
        const show=()=>{
          if(run!==generation)return;
          current=idx;startBeat=onset;pulse=length/step.beats/2;
          update(active,step,idx+1,steps.length);
        };
        const delay=(onset-ctx.currentTime)*1000;
        if(delay<=10)show();else at(onset,show);
        when+=length;
        future=when;
        at(when-.085,()=>{
          if(run!==generation)return;
          i=hold?current:idx+1;
          schedule();
        });
      }
      schedule();
    } catch(err){if(run===generation){console.error(err);unavailable();}}
  }
  const hide=()=>{if(page.hidden)release();};
  page?.addEventListener("visibilitychange",hide);
  page?.defaultView?.addEventListener("pagehide",release);
  function dispose(){
    release();
    page?.removeEventListener("visibilitychange",hide);
    page?.defaultView?.removeEventListener("pagehide",release);
  }
  return {play,stop,release,dispose,hit,waitPulse,togglePause,join(){return takeOver?.()||false;},
    get paused(){return paused;},get volume(){return volume;},
    setVolume(value){
      if(!Number.isFinite(value))return;
      volume=Math.max(0,Math.min(1,value));
      if(active?.startsWith("preview:"))applyVolume();
    },
    get elapsed(){return Math.max(0,now()-startBeat);},
    get active(){return active;},get current(){return current;},
    setHold(value){hold=!!value;},get remaining(){return Math.max(0,future-now());}};
}
