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
export function validItem(item) {
  try {
    const t = restoreSong(item);
    if (!t || typeof item.id!=="string" || typeof item.settings.tone!=="string" || typeof item.uid !== "string" || !Number.isFinite(item.savedAt) || !/^[a-z0-9-]+$/.test(item.uid) || typeof item.name !== "string" ||
        !Object.hasOwn(tones, item.settings.tone) || !speeds.includes(item.settings.rate) ||
        !Number.isInteger(item.settings.shift) || !Number.isInteger(item.settings.octave) ||
        typeof item.settings.simplify!=="boolean" || typeof item.settings.optimize!=="boolean" ||
        item.chords !== chordText(t) || item.version!==t.version || item.name.length>100) return false;
    arrange(t, item.settings);
    return true;
  } catch { return false; }
}
export function readLibrary(key=storageKey) {
  try { return normalizeLibrary(JSON.parse(localStorage.getItem(key))); }
  catch { return normalizeLibrary(null); }
}
export function normalizeLibrary(data) {
  const empty = { bookmarks:[], versions:[], recent:[], draft:"", attachment:"", freeTone:"warmSynth",profile:null,history:[] };
  try {
    empty.profile = cleanProfile(data?.profile);
    if (!data) return empty;
    for (const group of ["versions","recent","history"]) {
      if (Array.isArray(data[group])) empty[group] = data[group].filter(validItem).map(v=>{
        const {uid,id,name,version,chords,savedAt}=v;
        const {shift,tone,octave,rate,simplify,optimize}=v.settings;
        return {uid,id,name,version,chords,savedAt,settings:{shift,tone,octave,rate,simplify,optimize}};
      });
    }
    if (Array.isArray(data.bookmarks)) empty.bookmarks = [...new Set(data.bookmarks.filter(templateById))];
    if (typeof data.draft === "string") empty.draft = data.draft.slice(0,2000);
    if (templateById(data.attachment)?.sourceKind === "original") empty.attachment = data.attachment;
    if (typeof data.freeTone==="string" && Object.hasOwn(tones, data.freeTone)) empty.freeTone = data.freeTone;
  } catch { /* Private browsing or an invalid earlier schema. Writes still report errors. */ }
  return empty;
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
