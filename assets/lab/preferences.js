import { templates } from "./catalog.js";
import { applyIntent } from "./intent.js";

export const speeds = [.5,.75,1,1.25,1.5];
export const styles = [...new Set(templates.map(t=>t.style))].sort();
export const defaultProfile = () => ({low:null,high:null,tone:"",style:"",gesture:"original",rate:1,octave:0});
export const soundNames = { guitar:"Nylon Guitar", cello:"Deep Cello", warmSynth:"Warm Synth", brightSynth:"Bright Synth", retroSynth:"Retro Synth" };
export function cleanProfile(value) {
  if (!value || typeof value.tone!=='string' || (value.tone!=="" && !Object.hasOwn(soundNames,value.tone)) ||
      (value.style!=="" && !styles.includes(value.style)) ||
      !["original","fixed-right","easy"].includes(value.gesture) ||
      !speeds.includes(value.rate) || ![-1,0,1].includes(value.octave)) return null;
  const {low,high,tone,style,gesture,rate,octave}=value;
  if (!(low===null && high===null) && !(Number.isInteger(low) && Number.isInteger(high) &&
      low>=33 && high<=84 && high>low)) return null;
  return {low,high,tone,style,gesture,rate,octave};
}

export const noteName = n=>["C","C♯","D","D♯","E","F","F♯","G","G♯","A","A♯","B"][n%12]+(Math.floor(n/12)-1);
export const noteHz = n=>440*2**((n-69)/12);
export const labels = {soft:"Soft & slow",cinema:"Cinematic",lower:"A little lower",simple:"Easy practice",profile:"My preferences"};
export function changeFor(song,settings,kind,profile) {
  const intent = {result:"edit",semitones:0,tone:"keep",register:"keep",pace:"keep",harmony:"keep",hands:"keep"};
  const edits = {
    soft:{tone:"guitar",register:"low",pace:"0.75"},
    cinema:{tone:"cello",register:"original",pace:"1"},
    lower:{semitones:-2,hands:"preserve-right"},
    simple:{hands:"easy",harmony:"simplify",pace:"0.75"}
  };
  if (kind==="profile" && cleanProfile(profile)) {
    edits.profile={tone:profile.tone || "keep",hands:profile.gesture,
      pace:String(profile.rate),register:["low","original","high"][profile.octave+1]};
  }
  if (!Object.hasOwn(edits,kind)) throw new Error("Save your music preferences first.");
  return applyIntent(song,settings,{...intent,...edits[kind]});
}

export function sameSettings(a,b) {
  return ["shift","tone","octave","simplify","optimize","rate"].every(k=>a[k]===b[k]);
}
export const belongs = (item,song) => item.id===song.id && item.version===song.version &&
  item.chords===song.phrases.map(row=>row.join(" ")).join(" | ");

// Normalize autocorrelation by the energy in the overlapping windows. Only accept
// a periodic, sufficiently loud single tone, never a quiet or ambiguous buffer.
export function detectPitch(x,rate) {
  if (!Number.isFinite(rate) || rate<8000 || !x?.length) return null;
  const lo=Math.max(1,Math.floor(rate/3000)), hi=Math.ceil(rate/52);
  const length=Math.min(x.length-hi,2048);
  if (length<hi) return null;
  let mean=0, power=0;
  for (let i=0;i<x.length;i++) mean+=x[i];
  mean/=x.length;
  for (let i=0;i<length;i++) power+=(x[i]-mean)**2;
  if (!Number.isFinite(power) || Math.sqrt(power/length)<.012) return null;
  const scores=new Float32Array(hi+1);
  for(let lag=lo;lag<=hi;lag++) {
    let corr=0, e=0;
    for(let i=0;i<length;i+=2) {
      const a=x[i]-mean, b=x[i+lag]-mean;
      corr+=a*b;
      e+=a*a+b*b;
    }
    scores[lag]=2*corr/(e || 1);
    if (lag<lo+2) continue;
    const s=scores[lag-1], before=scores[lag-2], after=scores[lag];
    if (s>.9 && s>before && s>=after) {
      const offset=(before-after)/(2*(before+after-2*s));
      const hz=rate/(lag-1+offset);
      const midi=69+12*Math.log2(hz/440);
      return midi>=32.5 && midi<84.5 ? midi : null;
    }
  }
  return null;
}
