import { templates } from "./catalog.js";
import { arrange, customTemplate } from "./arrange.js";
import { cleanProfile, soundNames, speeds } from "./preferences.js";
export const tones = soundNames;
export const templateById = id => templates.find(t => t.id === id);
export const initial = t => ({ shift:0, tone:t.tone, octave:0, rate:1, simplify:false, optimize:false });
export const chordText = t => t.phrases.map(p => p.join(" ")).join(" | ");
export const signed = n => n === 0 ? "0" : n > 0 ? "+" + n : "−" + Math.abs(n);
export const escapeHTML = value => String(value).replace(/[&<>"']/g, c => ({
  "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"
})[c]);
export const storageKey = "gesture-music-lab.studio.v1";
export function restoreSong(item) {
  if (item.id === "custom") return customTemplate(item.chords);
  return templateById(item.id);
}
// Older v1 arrangements may lack a later optional control. Only fill
// absent fields. Invalid explicit settings remain available for recovery.
export function restoreSettings(song, settings) {
  if (!settings || typeof settings !== "object" || Array.isArray(settings)) return null;
  const next = {...initial(song), ...settings};
  if (!Object.hasOwn(tones,next.tone) || !speeds.includes(next.rate)) return null;
  try { arrange(song,next); } catch { return null; }
  return next;
}
export function validItem(item) {
  try {
    const t = restoreSong(item);
    return Boolean(t && typeof item.id==="string" && typeof item.uid==="string" &&
      Number.isFinite(item.savedAt) && /^[a-z0-9-]+$/.test(item.uid) &&
      typeof item.name==="string" && item.name.length<=100 &&
      item.chords===chordText(t) && item.version===t.version && restoreSettings(t,item.settings));
  } catch { return false; }
}

// A projection may add defaults but must never silently change a stored value.
// Object order differs between the browser and the snapshot service.
export function preservesFields(input, projected) {
  if (input===projected) return true;
  if (!input || !projected || typeof input!=="object" || typeof projected!=="object") return false;
  if (Array.isArray(input)!==Array.isArray(projected) ||
      (Array.isArray(input) && input.length!==projected.length)) return false;
  return Object.keys(input).every(k=>input[k]===undefined ||
    (Object.hasOwn(projected,k) && preservesFields(input[k],projected[k])));
}
const groups = ["versions","recent","history","bookmarks"];
function storedItem(v) {
  if (!validItem(v)) return null;
  const {uid,id,name,version,chords,savedAt}=v;
  const {shift,tone,octave,rate,simplify,optimize}={...initial(restoreSong(v)),...v.settings};
  return {uid,id,name,version,chords,savedAt,settings:{shift,tone,octave,rate,simplify,optimize}};
}
export function normalizeLibrary(data, skipped=[]) {
  const view = { bookmarks:[], versions:[], recent:[], draft:"", attachment:"", freeTone:"warmSynth",profile:null,history:[] };
  if (!data) return view;
  view.profile = cleanProfile(data.profile);
  for (const group of groups) {
    if (!Array.isArray(data[group])) continue;
    const seen = new Set();
    data[group].forEach((value,index)=>{
      const item = group==="bookmarks" ? templateById(value)?.id : storedItem(value);
      const id = group==="bookmarks" ? item : item?.uid;
      if (!id || seen.has(id) || !preservesFields(value,item)) {
        skipped.push({group,index,value});
        return;
      }
      view[group].push(item);
      seen.add(id);
    });
  }
  if (typeof data.draft === "string") view.draft = data.draft.slice(0,2000);
  if (templateById(data.attachment)?.sourceKind === "original") view.attachment = data.attachment;
  if (typeof data.freeTone==="string" && Object.hasOwn(tones, data.freeTone)) view.freeTone = data.freeTone;
  return view;
}

// Keep recovery data outside the playable view, guest imports and cloud payloads.
// No migration runs on load. Ordinary edits write back to the existing v1 key.
const sources = new WeakMap();
export function readLibrary(key=storageKey) {
  let raw, data;
  try {
    raw = localStorage.getItem(key);
    data = raw===null ? {} : JSON.parse(raw);
  } catch { /* Unreadable storage must not be replaced with an empty Studio. */ }
  const skipped = [], view = normalizeLibrary(data, skipped);
  const readOnly = !data || typeof data!=="object" || Array.isArray(data) ||
    groups.some(k=>Object.hasOwn(data,k) && !Array.isArray(data[k]));
  const extras = new Map();
  if (!readOnly) for (const k of Object.keys(data)) {
    if (groups.includes(k)) continue;
    if (!Object.hasOwn(view,k) || !preservesFields(data[k],view[k])) {
      extras.set(k, JSON.stringify(view[k]));
    }
  }
  sources.set(view,{key,raw,data,readOnly,skipped,extras});
  return view;
}
export function writeLibrary(key, view) {
  const source = sources.get(view);
  if (!source || source.key!==key || source.readOnly || source.raw!==localStorage.getItem(key)) {
    throw new Error("Studio changed or unavailable.");
  }
  const next = {...source.data,...view};
  for (const [k,initial] of source.extras) {
    if (Object.hasOwn(view,k) && JSON.stringify(view[k])!==initial) {
      throw new Error("Cannot replace an unsupported field.");
    }
    next[k]=source.data[k];
  }
  for (const group of groups) next[group]=view[group].slice();
  for (const {group,index,value} of source.skipped) next[group].splice(index,0,value);
  const raw=JSON.stringify(next);
  localStorage.setItem(key,raw);
  source.raw=raw;
}
export function needsRecovery(view) {
  const source=sources.get(view);
  return Boolean(source && (source.readOnly || source.skipped.length || source.extras.size));
}
export function recoveryHTML(view) {
  if (!needsRecovery(view)) return "";
  const {skipped,raw,readOnly}=sources.get(view);
  if (raw===undefined) return '<p class="muted">Allow browser storage to open your library.</p>';
  const entries=skipped.map(({group,value})=>{
    const label=typeof value==="string" ? value : typeof value?.name==="string" ? value.name : group;
    const chords=typeof value?.chords==="string" ? value.chords : "";
    return `<p><b>${escapeHTML(label)}</b> ${escapeHTML(chords)}</p>`;
  }).join("");
  return `<section><h2>Library recovery</h2>
    <p class="muted">${readOnly?"This library is read-only.":"Some items can’t be opened in this version."}
    Your original data is still in this browser. Export a copy before clearing site data.</p>
    ${entries}<button class="btn" data-action="export-recovery">Export Library</button></section>`;
}
export function exportRecovery(view) {
  const raw=sources.get(view)?.raw;
  if (typeof raw!=="string") return;
  const href=URL.createObjectURL(new Blob([raw],{type:"application/json"}));
  Object.assign(document.createElement("a"),{href,download:"gesture-lab-library.json"}).click();
  setTimeout(()=>URL.revokeObjectURL(href),3000);
}
export function itemFor(song, settings) {
  return { uid:crypto.randomUUID(), id:song.id, name:song.title, version:song.version,
    chords:chordText(song), settings:{...settings}, savedAt:Date.now() };
}
export function matches(t, query, style, level) {
  const text = [t.title,t.style,t.difficulty,t.source,tones[t.tone],chordText(t)].join(" ").toLowerCase();
  return (!style || t.style === style) && (!level || t.difficulty === level) &&
    query.toLowerCase().trim().replaceAll("♭","b").replaceAll("♯","#").split(/\s+/).every(q => text.includes(q));
}
