// The audio clock drives the arrangement. UI callbacks only highlight the
// current chord, and a short lookahead keeps the next attack on the beat.
import { SynthEngine } from "../music.js";
import { ensemble } from "./ensemble.js";
export function createPreview(update,fail) {
  let synth=new SynthEngine();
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
    },Math.max(1,(job.at-synth.ctx.currentTime)*1000));
  }
  function at(time,invoke){
    const job={at:time,invoke};
    jobs.add(job);
    arm(job);
  }
  async function togglePause(){
    if(!active?.startsWith("preview:") || !synth.ctx)return;
    const change=++toggleId;
    paused=!paused;
    for(const job of jobs)clearTimeout(job.timer);
    update(active);
    try{
      if(paused)await synth.ctx.suspend();
      else {
        await synth.ctx.resume();
        if(change===toggleId)for(const job of jobs)arm(job);
      }
    }catch{if(change===toggleId)unavailable();}
  }
  function stop() {
    generation++;toggleId++;paused=false;
    clearTimeout(idle);
    for(const job of jobs)clearTimeout(job.timer);
    jobs.clear();
    band?.stop();synth.stop();recent=[];
    active=null;hold=false;takeOver=null;future=0;
    // Give releases time to fade. Reuse this same context on the next play.
    if(synth.ctx)idle=setTimeout(()=>synth.ctx.suspend().catch(()=>{}),650);
    update(null);
  }
  function release(){
    stop();clearTimeout(idle);
    if(synth.ctx)void synth.ctx.close().catch(()=>{});
    synth=new SynthEngine();
    band=null;
  }
  function ensure(){
    synth.ensureContext();
    if(!band)band=ensemble(synth.ctx,synth.masterGain);
    return synth.ctx;
  }
  function unavailable(){
    stop();fail("Couldn’t play audio. Check your sound settings and try again.");
  }
  // Limit ringing notes during glissandi but keep a little overlap. A sweep
  // can schedule several different notes in a single pointer event.
  function hit(midi,velocity,pan,delay=0){
    if(active!=="jam"||!band)return;
    const now=synth.ctx.currentTime,t=now+delay;
    recent=recent.filter(x=>now-x.at<1.72);
    const last=recent.at(-1);
    if(last && Math.abs(t-last.at)<.018 && midi===last.pitch)return;
    for(const x of recent)if(x.pitch===midi || t-x.at>.9)x.part.cut(t,.09);
    while(recent.length>=4)recent.shift().part.cut(t,.07);
    const level=velocity*(last && t-last.at<.095?.74:1);
    recent.push({at:t,pitch:midi,part:band.solo(midi,level,pan,t,voice)});
  }
  function waitPulse(min){
    const now=synth.ctx?.currentTime||0;
    const beat=2*pulse;
    const target=now+min;
    const down=startBeat+Math.floor((target-startBeat)/beat)*beat;
    const upbeat=down+beat*(voice==="sunday-coffee"?2/3:.5);
    return ((upbeat>=target?upbeat:down+beat)-now)*1000;
  }
  async function play(key,steps,tone,rate=1,opts={}){
    const same=active===key;
    stop();
    if((same&&!opts.restart)||!steps.length)return;
    clearTimeout(idle);
    const run=generation;
    active=key;current=opts.index||0;hold=!!opts.hold;
    try{
      const ctx=ensure();
      await ctx.resume();
      if(run!==generation)return;
      if(document.hidden){stop();return;}
      if(ctx.state!=="running")throw Error("Audio unavailable");
      synth.setTone(tone);
      let i=current,when=ctx.currentTime+.009;
      let loop=!!opts.loop;
      const rich=!!steps[0].colour;
      voice=steps[0].colour?.id;
      gain=rich?.36:.26;
      synth.setVolume(gain*(key.startsWith("preview:")?volume:1));
      // Take over the written melody without replaying the current chord.
      if(rich && steps.length>1 && !key.startsWith("compare") && !key.startsWith("preview:"))takeOver=()=>{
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
            at(when+(rich?.43:0),stop);
            return;
          }
        }
        const step=steps[i],length=step.durationMs/rate/1000;
        const idx=i;
        if(when<ctx.currentTime-.08)when=ctx.currentTime+.005;
        const onset=when;
        if(rich)band.chord(step,tone,onset,length,{solo:active==="jam",level:active==="jam"?.85:1});
        else {
          synth.releaseVoices();synth.currentKey=null;
          synth.playNotes(step.notes);
        }
        const show=()=>{
          if(run!==generation)return;
          current=idx;startBeat=onset;pulse=length/step.beats/2;
          update(active,step,idx+1,steps.length);
        };
        const delay=(onset-ctx.currentTime)*1000;
        if(delay<=10)show();else at(onset,show);
        when+=length;
        future=when;
        at(when-(rich?.085:0),()=>{
          if(run!==generation)return;
          i=hold?current:idx+1;
          schedule();
        });
      }
      schedule();
    } catch(err){if(run===generation){console.error(err);unavailable();}}
  }
  document.addEventListener("visibilitychange",()=>{if(document.hidden)stop();});
  window.addEventListener("pagehide",stop);
  return {play,stop,release,hit,waitPulse,togglePause,join(){return takeOver?.()||false;},
    get paused(){return paused;},get volume(){return volume;},
    setVolume(value){
      if(!Number.isFinite(value))return;
      volume=Math.max(0,Math.min(1,value));
      if(active?.startsWith("preview:"))synth.setVolume(gain*volume);
    },
    get elapsed(){return Math.max(0,(synth.ctx?.currentTime||0)-startBeat);},
    get active(){return active;},get current(){return current;},
    setHold(value){hold=!!value;},get remaining(){return Math.max(0,future-(synth.ctx?.currentTime||0));}};
}
