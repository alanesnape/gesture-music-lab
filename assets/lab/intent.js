// This module is shared by the browser and the gateway. It never initiates a
// device request, writes a version, or treats a model's text as music data.
import { arrange, customTemplate } from "./arrange.js";
import { templates } from "./catalog.js";
import { toneIds as sounds } from "./score.js";
import { slotCenter, slotAt } from "./cues.js";
import { chord } from "../../src/engine/music/index.js";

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

// Verify the same layout that the stage uses, without creating a camera or
// generating a gesture. Each tile must identify one audible harmony.
function checkPlayable(score,settings) {
  const tiles = new Map();
  for (const step of score.steps) {
    const center = slotCenter(step.slot, step.slots);
    const pitches = chord(step.chord);
    const id = step.notes.join(",");
    if (!center || slotAt(step, center.x, center.y) !== step.slot ||
        tiles.has(step.slot) && tiles.get(step.slot) !== id ||
        pitches.length !== step.notes.length || step.notes.some((n, i) =>
          !Number.isInteger(n) || n < 0 || n > 127 || n % 12 !== pitches[i] % 12) ||
        step.durationMs/settings.rate<=100) {
      reject("unplayable","These settings cannot be played reliably. Try a slower or simpler version.");
    }
    tiles.set(step.slot, id);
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
  // The same right-hand pinch plays every tile. The saved fixed-right and
  // preserve-right preferences therefore require no harmonic substitution.
  if (intent.hands==="easy") next.optimize=true;
  if (intent.hands==="original") next.optimize=false;
  validateSettings(next);
  const after=arrange(song,next);
  checkPlayable(after,next);
  // Do not present an unchanged performance as a new arrangement.
  if (settings.tone===next.tone && settings.rate===next.rate && before.steps.every((s,i)=>
      s.slot===after.steps[i].slot && s.notes.join(",")===after.steps[i].notes.join(","))) {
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
