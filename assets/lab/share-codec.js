import { arrange, customTemplate } from "./arrange.js";
import { accompaniment, genreNames, moodNames } from "./generator.js";
import { chordText, templateById, tones } from "./library.js";
import { speeds } from "./preferences.js";
import { makeProject } from "./projects.js";

const maxLength=6144;
const invalid=()=>new Error("This arrangement link is invalid or unsupported.");
const check=ok=>{if(!ok)throw invalid();};
const supportedTone=t=>typeof t==="string" && Object.hasOwn(tones,t);

// Keep the wire format independent of the private project model. In particular,
// names, prompts, notes, source text, identifiers and media never enter a link.
function fields({song,settings,guide,theme}) {
  const {id,version,mappingKey,bpm,tone,difficulty,timing,style,backing}=song;
  const {shift,octave,rate,simplify,optimize}=settings;
  return {
    v:1,id,version,chords:chordText(song),mappingKey,beats:song.beats.map(row=>row.slice()),
    bpm,tone,difficulty,timing,style,mood:song.mood??null,
    backing:backing?{style:backing.style,variation:backing.variation}:null,
    settings:{shift,octave,rate,simplify,optimize,tone:settings.tone},guide,theme
  };
}

function restore(data) {
  const {v,id,version,chords,mappingKey,beats,bpm,tone,difficulty,timing,style,mood,backing,settings,guide,theme}=data;
  check(v===1 && typeof id==="string" && typeof chords==="string");
  check(["guided","assisted","free"].includes(guide) && ["starfield","camera"].includes(theme));
  check(["Easy","Intermediate"].includes(difficulty) && Number.isInteger(bpm) && bpm>=30 && bpm<=240);
  check(supportedTone(tone) && supportedTone(settings.tone) && speeds.includes(settings.rate));
  check(Number.isInteger(settings.shift) && Number.isInteger(settings.octave) &&
    typeof settings.simplify==="boolean" && typeof settings.optimize==="boolean");

  let song;
  if(id==="custom"){
    song=customTemplate(chords);
    check(version===song.version && chords===chordText(song));
    Object.assign(song,{title:"Shared arrangement",source:"Shared chord progression",
      description:"A shared chord progression, ready to play.",mappingKey,beats,tone,difficulty,timing,style});
    if(backing!==null){
      check(timing==="authored" && moodNames.includes(mood) && genreNames.includes(style) &&
        backing.style===style && Number.isInteger(backing.variation) && backing.variation>=0 && backing.variation<=3);
      song.mood=mood;
      song.backing={style,variation:backing.variation};
      song.source="GestureLab · Local arrangement generator";
      song.description=accompaniment(style)+" with a "+mood.toLowerCase()+" melody.";
    }else check(style==="Custom" && timing==="preview" && mood===null);
  }else{
    // Resolve all credits, descriptions and artwork from the local catalogue.
    // The authored melody references exact chord positions in this edition.
    const original=templateById(id);
    check(original && version===original.version && chords===chordText(original) &&
      mappingKey===original.mappingKey && timing===original.timing && tone===original.tone &&
      difficulty===original.difficulty && style===original.style && mood===null && backing===null &&
      JSON.stringify(beats)===JSON.stringify(original.beats));
    song={...original};
  }
  song.bpm=bpm;
  // Also verify that the base hand map remains playable if optimization is
  // later switched off. The compiler checks beat dimensions and pitch limits.
  if(settings.optimize)arrange(song);
  arrange(song,settings);
  return song;
}

function pack(data) {
  const bytes=new TextEncoder().encode(JSON.stringify(data));
  check(bytes.length<=maxLength*3/4);
  return btoa(String.fromCharCode(...bytes)).replaceAll("+","-").replaceAll("/","_").replace(/=+$/,"");
}

export function encodeArrangement(project) {
  try{
    const data=fields(project);
    restore(data);
    // Verify V1 metadata before retiring the display choice in new links.
    return pack({...data,theme:"camera"});
  }catch{throw invalid();}
}

export function decodeArrangement(payload) {
  try{
    check(typeof payload==="string" && payload.length<=maxLength && /^[A-Za-z0-9_-]+$/.test(payload));
    const raw=atob(payload.replaceAll("-","+").replaceAll("_","/"));
    const bytes=Uint8Array.from(raw,c=>c.charCodeAt(0));
    const data=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes));
    const song=restore(data);
    // Accept exactly the canonical V1 shape. Extra fields at any depth,
    // duplicate keys, alternate encodings and noncanonical padding are invalid.
    check(pack(fields({song,settings:data.settings,guide:data.guide,theme:data.theme}))===payload);
    return makeProject(song,data.settings,{guide:data.guide,
      ...(song.id!=="custom" && {rootId:song.id,parentId:song.id})});
  }catch{throw invalid();}
}
