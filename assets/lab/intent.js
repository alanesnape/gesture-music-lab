// This module is shared by the browser and the gateway. It never initiates a
// device request, writes a version, or treats a model's text as music data.
import { arrange, customTemplate, chordName } from "./arrange.js";
import { templates } from "./catalog.js";
import { readPose, horns, chordNotes, TONE_PRESETS } from "../music.js";

const sounds = Object.keys(TONE_PRESETS);
const rates = [.5,.75,1,1.25,1.5];
const profileChoices = {
  tone:["",...sounds], style:["",...new Set(templates.map(t=>t.style))],
  gesture:["original","easy","fixed-right"], rate:rates, octave:[-1,0,1]
};
const fields = ["shift","octave","tone","simplify","optimize","rate"];
const record = v => v !== null && typeof v==="object" && !Array.isArray(v);
const exact = (obj,keys) => record(obj) && Object.keys(obj).length===keys.length && keys.every(k=>Object.hasOwn(obj,k));
const same = (a,b) => fields.every(k=>a[k]===b[k]);

// Keep the provider schema and our local allowlist identical. Even a successful
// strict tool call is untrusted until applyIntent validates it again.
const choices = {
  result:["edit","unsupported","needs-melody"],
  semitones:Array.from({length:25},(_,i)=>i-12),
  tone:["keep",...sounds],
  register:["keep","low","original","high"],
  pace:["keep","slower","faster",...rates.map(String)],
  harmony:["keep","simplify","original"],
  hands:["keep","easy","original","fixed-right","preserve-right"]
};
export const intentSchema = {
  type:"object", additionalProperties:false, required:Object.keys(choices),
  properties:Object.fromEntries(Object.entries(choices).map(([key,values])=>[key,{
    type:key==="semitones"?"integer":"string", enum:values
  }]))
};

export class ArrangementError extends Error {
  constructor(code, message) {
    super(message);
    this.name="ArrangementError";
    this.code=code;
  }
}
function reject(code,message) { throw new ArrangementError(code,message); }

function validateSettings(s) {
  if (!exact(s,fields) || !Number.isInteger(s.shift) || Math.abs(s.shift)>12 ||
      ![-1,0,1].includes(s.octave) || !sounds.includes(s.tone) || !rates.includes(s.rate) ||
      typeof s.simplify!=="boolean" || typeof s.optimize!=="boolean") {
    reject("invalid_settings","Choose a supported pitch, sound, speed and hand position.");
  }
}

export function validateRequest(body) {
  const allowed = ["prompt","songId","chords","settings","profile"];
  if (!record(body) || Object.keys(body).some(k=>!allowed.includes(k)) ||
      typeof body.prompt!=="string" || !body.prompt.trim() || body.prompt.length>600 ||
      typeof body.songId!=="string" || typeof body.chords!=="string" || body.chords.length>4096) {
    reject("invalid_request","Choose a template and enter a request of up to 600 characters.");
  }
  validateSettings(body.settings);
  const p = body.profile ?? {};
  if (!record(p) || Object.entries(p).some(([key,value])=>!Object.hasOwn(profileChoices,key) ||
      !profileChoices[key].includes(value))) {
    reject("invalid_profile","Check your sound, style, speed and gesture preferences.");
  }
  let song;
  try {
    song = body.songId==="custom" ? customTemplate(body.chords) : templates.find(t=>t.id===body.songId);
    if (!song || song.phrases.map(row=>row.join(" ")).join(" | ")!==body.chords) throw Error();
    arrange(song,body.settings);
  } catch {
    reject("invalid_song","This chord sequence is unavailable. Reopen the template and try again.");
  }
  return {song,prompt:body.prompt.trim(),settings:{...body.settings},profile:{...p}};
}

// Round-trip each compiled shape through the same geometric decoder as the
// instrument, without publishing any landmarks or injecting a performance.
function modelHand(fingers, side, major=true) {
  const points=Array.from({length:21},()=>({x:.5,y:.5}));
  if (!major) points[0].x=.4;
  points[4].x += (fingers.includes("thumb") ? .1 : -.1) * side;
  ["index","middle","ring","little"].forEach((name,i)=>{
    points[8+i*4].y=fingers.includes(name) ? .2 : .7;
  });
  return points;
}
function checkPlayable(score,settings) {
  for (const step of score.steps) {
    const left=modelHand(step.leftFingers,-1,step.major), right=modelHand(step.rightFingers,1);
    const pose=readPose(left,right);
    if (!pose || horns(right) || Object.keys(step.pose).some(k=>pose[k]!==step.pose[k]) ||
        chordName(pose,score.mappingKey)!==step.chord ||
        chordNotes(pose,score.tonicHz).some((f,i)=>!Number.isFinite(f) || f<=0 || f!==step.notes[i]) ||
        step.durationMs/settings.rate<=100) {
      reject("unplayable","These settings cannot be played reliably. Try a slower or simpler version.");
    }
  }
}
export function applyIntent(song,settings,intent) {
  validateSettings(settings);
  if (!exact(intent,Object.keys(choices)) || Object.entries(choices).some(([key,values])=>!values.includes(intent[key]))) {
    reject("invalid_intent","The suggestion failed validation. Your arrangement is unchanged.");
  }
  if (intent.result==="needs-melody") {
    reject("needs_melody","There is no verified melody for a vocal range match. Try Higher or Lower by ear.");
  }
  if (intent.result!=="edit") {
    reject("unsupported","Try asking for a change to pitch, sound, speed, chords or hand shapes.");
  }
  const before=arrange(song,settings);
  const next={...settings,shift:settings.shift+intent.semitones};
  if (Math.abs(next.shift)>12) reject("pitch_limit","Choose a smaller pitch change within one octave of the original.");
  if (intent.tone!=="keep") next.tone=intent.tone;
  if (intent.register!=="keep") next.octave=["low","original","high"].indexOf(intent.register)-1;
  if (intent.pace==="slower" || intent.pace==="faster") {
    const index=rates.indexOf(settings.rate)+(intent.pace==="slower"?-1:1);
    if (!rates[index]) reject("pace_limit","The requested speed is outside the practice range.");
    next.rate=rates[index];
  } else if (intent.pace!=="keep") next.rate=Number(intent.pace);
  if (intent.harmony!=="keep") next.simplify=intent.harmony==="simplify";
  if (intent.hands==="fixed-right") {
    if (intent.harmony==="original" && before.canSimplify) {
      reject("hand_conflict","A fixed index would change the original seventh chords. Choose which to keep.");
    }
    if (before.canSimplify) next.simplify=true;
  }
  if (intent.hands==="easy") next.optimize=true;
  if (intent.hands==="original") next.optimize=false;
  validateSettings(next);
  const after=arrange(song,next);
  checkPlayable(after,next);
  if (intent.hands==="fixed-right" && after.steps.some(s=>s.rightFingers.join()!=="index")) {
    reject("hand_conflict","A fixed right index cannot play all these chords. Keep the original hand shapes.");
  }
  if (intent.hands==="preserve-right" && after.steps.some((s,i)=>s.rightFingers.join()!==before.steps[i].rightFingers.join())) {
    reject("hand_conflict","This change would move your right hand. Keep the original chords to preserve its shape.");
  }
  // Do not present an unchanged performance as a new arrangement.
  if (settings.tone===next.tone && settings.rate===next.rate && settings.shift===next.shift &&
      settings.octave===next.octave && before.steps.every((s,i)=>
        s.voicing===after.steps[i].voicing && s.degree===after.steps[i].degree)) {
    reject("unchanged","This arrangement already sounds and plays that way. Try another change.");
  }
  return next;
}

export function verifyProposal(song,settings,response) {
  if (!exact(response,["settings","intent"])) reject("invalid_response","The suggestion could not be verified.");
  validateSettings(response.settings);
  const replay=applyIntent(song,settings,response.intent);
  if (!same(replay,response.settings)) reject("invalid_response","The arrangement changed. Ask for a new suggestion.");
  return replay;
}
