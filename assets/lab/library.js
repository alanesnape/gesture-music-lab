import { templates } from "./catalog.js";
import { arrange, customTemplate } from "./arrange.js";
export const tones = { guitar: "Nylon Guitar", cello: "Deep Cello", warmSynth: "Warm Synth",
  brightSynth: "Bright Synth", retroSynth: "Retro Synth" };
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
function validItem(item) {
  try {
    const t = restoreSong(item);
    if (!t || typeof item.uid !== "string" || !Number.isFinite(item.savedAt) || !/^[a-z0-9-]+$/.test(item.uid) || typeof item.name !== "string" ||
        !Object.hasOwn(tones, item.settings.tone) || ![.5,.75,1,1.25,1.5].includes(item.settings.rate)) return false;
    arrange(t, item.settings);
    return true;
  } catch { return false; }
}
export function readLibrary() {
  const empty = { bookmarks:[], versions:[], recent:[], draft:"", attachment:"", freeTone:"warmSynth" };
  try {
    const data = JSON.parse(localStorage.getItem(storageKey));
    if (!data) return empty;
    for (const group of ["versions","recent"]) {
      if (Array.isArray(data[group])) empty[group] = data[group].filter(validItem);
    }
    if (Array.isArray(data.bookmarks)) empty.bookmarks = [...new Set(data.bookmarks.filter(templateById))];
    if (typeof data.draft === "string") empty.draft = data.draft.slice(0,2000);
    if (templateById(data.attachment)?.sourceKind === "original") empty.attachment = data.attachment;
    if (Object.hasOwn(tones, data.freeTone)) empty.freeTone = data.freeTone;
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
