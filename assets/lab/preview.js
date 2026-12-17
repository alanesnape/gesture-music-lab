// The audio clock drives the arrangement. UI callbacks only highlight the
// current chord, and a short lookahead keeps the next attack on the beat.
import { SynthEngine } from "../music.js";
import { ensemble } from "./ensemble.js";
export function createPreview(update,fail) {
  const synth=new SynthEngine();
  let generation=0, active=null, band=null, timer=0, highlighter=0, hold=false;
  let current=0, future=0, takeOver=null, startBeat=0, pulse=.4, voice="", recent=[];
  function stop() {
    generation++;
    clearTimeout(timer);clearTimeout(highlighter);
    band?.stop();synth.stop();recent=[];
    active=null;hold=false;takeOver=null;future=0;
    update(null);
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
    const run=generation;
    active=key;current=opts.index||0;hold=!!opts.hold;
    try{
      const ctx=ensure();
      if(ctx.state!=="running")await ctx.resume();
      if(run!==generation)return;
      if(document.hidden){stop();return;}
      if(ctx.state!=="running")throw Error("Audio unavailable");
      synth.setTone(tone);
      let i=current,when=ctx.currentTime+.009;
      let loop=!!opts.loop;
      const rich=!!steps[0].colour;
      voice=steps[0].colour?.id;
      synth.setVolume(rich?.36:.26);
      // Take over the written melody without replaying the current chord.
      if(rich && steps.length>1 && !key.startsWith("compare"))takeOver=()=>{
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
            timer=setTimeout(()=>{if(run===generation)stop();},Math.max(0,(when-ctx.currentTime)*1000)+(rich?430:0));
            return;
          }
        }
        const step=steps[i],length=step.durationMs/rate/1000;
        const idx=i;
        if(when<ctx.currentTime-.08)when=ctx.currentTime+.005;
        const onset=when;
        if(rich)band.chord(step,tone,onset,length,{solo:loop,level:loop?.85:1});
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
        if(delay<=10)show();else highlighter=setTimeout(show,delay);
        when+=length;
        future=when;
        timer=setTimeout(()=>{
          if(run!==generation)return;
          i=hold?current:idx+1;
          schedule();
        },Math.max(1,(when-ctx.currentTime)*1000-(rich?85:0)));
      }
      schedule();
    } catch(err){if(run===generation){console.error(err);unavailable();}}
  }
  document.addEventListener("visibilitychange",()=>{if(document.hidden)stop();});
  window.addEventListener("pagehide",stop);
  return {play,stop,hit,waitPulse,join(){return takeOver?.()||false;},
    get active(){return active;},get current(){return current;},
    setHold(value){hold=!!value;},get remaining(){return Math.max(0,future-(synth.ctx?.currentTime||0));}};
}
