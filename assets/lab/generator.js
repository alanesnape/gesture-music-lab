import { diatonic } from "../../src/engine/music/index.js";
import { KEYS } from "./score.js";

// A provider receives the user's brief and optional overrides, and returns a
// plain song snapshot. No prompt, key or recording leaves the browser.
const moods = {
  Nostalgic: {match:/nostalgi|memory|memories|home|rain|怀旧|回忆|回家|雨/, key:"D", bpm:76, genre:"Acoustic", title:"Postcards",
    changes:[[1,3,4,1],[1,2,5,1],[4,3,2,1]]},
  Dreamy: {match:/dream|float|night|moon|stars|梦|星|月|夜/, key:"F", bpm:72, genre:"Ambient", title:"Moonlight",
    changes:[[4,1,2,5],[1,4,3,4],[4,3,5,1]]},
  Peaceful: {match:/relax|calm|soft|peace|quiet|gentle|安静|治愈|平静|温柔/, key:"C", bpm:68, genre:"Ambient", title:"Still Water",
    changes:[[1,4,2,1],[1,2,4,5],[4,5,1,1]]},
  Melancholic: {match:/sad|melanchol|lonely|dark|忧|伤|孤单|悲/, key:"G", bpm:64, genre:"Cinematic", title:"Afterglow",
    changes:[[3,4,2,3],[2,4,3,5],[4,2,5,3]]},
  Romantic: {match:/love|roman|wedding|heart|爱|浪漫|婚礼/, key:"Bb", bpm:82, genre:"Jazz", title:"Two Letters",
    changes:[[2,5,1,4],[3,2,5,1],[1,4,5,1]]},
  Energetic: {match:/energy|energetic|fast|dance|upbeat|happy|bright|活力|快|欢快|跳舞|开心/, key:"A", bpm:118, genre:"Pop", title:"Sunrise",
    changes:[[1,5,4,5],[4,1,5,2],[1,4,5,1]]}
};
const genres = {
  Acoustic:[/acoustic|folk|guitar|民谣|木吉他/,"guitar","Fingerpicked chords"],
  Cinematic:[/cinema|film|orchestr|strings|电影|管弦|弦乐/,"cello","Sustained strings"],
  Jazz:[/jazz|swing|爵士|摇摆/,"warmSynth","Swing bass"],
  Ambient:[/ambient|lo[- ]?fi|氛围|环境/,"warmSynth","Flowing arpeggios"],
  Pop:[/\bpop\b|dance|流行/,"brightSynth","Pulsing bass"],
  Electronic:[/electro|synth|retro|disco|电子|合成器/,"retroSynth","Offbeat synth"]
};
const sounds = {
  electricPiano:/electric piano|rhodes|电钢琴|电钢/,softPiano:/piano|钢琴/,
  dreamPad:/dream pad|synth pad|氛围铺底|梦幻音垫/,ambientBells:/bells?|chimes?|钟声|铃声/,
  pluckedStrings:/plucked strings|pizzicato|拨弦/,
  cello:/cello|大提琴/,guitar:/guitar|吉他/,brightSynth:/bright synth|明亮合成器/,
  retroSynth:/retro synth|复古合成器/,warmSynth:/warm synth|温暖合成器/
};
const find = (items,match) => Object.keys(items).find(key => match(items[key]));
export const moodNames = Object.keys(moods), genreNames = Object.keys(genres);
export const accompaniment = genre => genres[genre][2];
export const keys = KEYS;

export function chordFor(key,degree,seventh=false) {
  return diatonic(key, "major", 4, seventh)[degree-1].symbol;
}

export function generateLocal({prompt="",mood,genre,tone,bpm,difficulty,duration},iteration=0) {
  const text = prompt.toLowerCase();
  mood ||= find(moods,m => m.match.test(text)) || "Dreamy";
  const recipe = moods[mood];
  genre ||= find(genres,g => g[0].test(text)) || recipe.genre;
  tone ||= find(sounds,rx => rx.test(text)) || genres[genre][1];
  difficulty ||= /advanced|intermediate|complex|进阶|复杂/.test(text) ? "Intermediate" : "Easy";
  const pace = /slow|慢/.test(text) ? 64 : /fast|快节奏/.test(text) ? 122 : recipe.bpm;
  bpm = Number(bpm || text.match(/(\d{2,3})\s*bpm/)?.[1] || pace);
  duration = Number(duration || text.match(/(\d{1,2})\s*(?:seconds?|secs?|s\b|秒)/)?.[1] || 30);
  if (!Number.isInteger(bpm) || bpm<48 || bpm>160) throw Error("Choose a tempo between 48 and 160 BPM.");
  if (!Number.isFinite(duration) || duration<8 || duration>90) throw Error("Choose a duration between 8 and 90 seconds.");
  const easy = difficulty==="Easy";
  const variation = iteration % 4;
  const key = recipe.key;
  const target = Math.round(duration*bpm/60);
  const bars = Math.max(4,Math.round(target/(easy ? 4 : 3)));
  const phrases = [], beats = [];
  // Use whole beats, but distribute rounding across the phrase so the
  // performance duration remains within one beat of the requested time.
  let elapsed = 0;
  for (let i=0;i<bars;i++) {
    const line = Math.floor(i/4);
    if (i%4===0) { phrases.push([]); beats.push([]); }
    const shape = recipe.changes[(line+iteration)%recipe.changes.length];
    const degree = i===bars-1 ? 1 : shape[i%4];
    phrases.at(-1).push(chordFor(key,degree,!easy && (i%3!==1 || genre==="Jazz")));
    const boundary = Math.round(target*(i+1)/bars);
    beats.at(-1).push(boundary-elapsed);
    elapsed = boundary;
  }
  const title = [recipe.title,recipe.title+" Reprise",recipe.title+" at Dawn",recipe.title+" at Dusk"][variation];
  return {
    id:"custom", version:1, source:"GestureLab · Local arrangement generator",
    timing:"authored", title, mappingKey:key, bpm, phrases, beats, style:genre,
    difficulty, tone, mood, backing:{style:genre,variation},
    description:accompaniment(genre)+" with a "+mood.toLowerCase()+" melody."
  };
}
export const localProvider = { label:"Local arrangement generator", generate:generateLocal };
