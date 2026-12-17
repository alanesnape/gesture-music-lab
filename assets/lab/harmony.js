// Performance notes are separate from the chord/pose stored with each take.
// Each row is a colour, a bass note, a hand-voiced middle register, and
// pairs of (beat, melody pitch). 60 = middle C. Times are local to the chord.
const songs = {
  "blue-hour": [
    ["maj9",38,[50,57,61,64,66], [0,78,1.5,76,2,73,3,69,3.5,71]],
    ["add9/C♯",37,[49,57,59,64,69], [0,73,.75,71,1.5,69]],
    ["maj9/B",35,[50,55,57,62,66], [0,66,.5,69,1,74]],
    ["m9",40,[52,55,59,62,66], [0,71,1,74,1.5,76,2.5,78]],
    ["6",43,[50,55,59,64,67],[0,76,.5,71]],
    ["6/9",38,[50,57,59,64,66],[0,69,.5,73,1,76,2,74]]
  ],
  sunroom: [
    ["add9",43,[50,55,59,62,69],[0,71,1,69,2.5,67]],
    ["maj7",48,[52,55,59,64],[0,67,1,64]],
    ["/B",47,[50,55,59,62],[0,62]],
    ["7",38,[50,54,57,60,62],[0,66,1.5,69,2,72]],
    ["m7",40,[52,55,59,62],[0,71,1,67,2.5,66]],
    ["add9",36,[48,55,62,64],[0,64,1,67]],
    ["7",38,[50,54,57,60,62],[0,66,.5,64]],
    ["6",43,[50,55,59,64],[0,62,1,67]]
  ],
  "night-drive":[
    ["m9",40,[52,59,62,66,67],[0,71,.75,74,1.5,78]],
    ["add9",38,[50,57,62,64,66],[0,76,1.25,74]],
    ["maj7",36,[48,55,59,64,67],[0,71,1,67,2,64]],
    ["7",35,[51,57,59,66],[0,66,1,63]],
    ["m",40,[52,55,59,64],[0,64,.75,67]],
    ["/D",38,[50,55,59,62,67],[0,71,1,74]],
    ["m7",45,[52,55,60,64],[0,72,.5,71]],
    ["7",35,[51,57,59,66],[0,69,.75,66,1.5,63]],
    ["m9",40,[52,59,62,66,67],[0,64,1,71]]
  ],
  "after-rain":[
    ["m9",38,[50,57,60,64,65],[0,69,1.5,72,2,76]],
    ["m7/C",36,[48,55,57,64],[0,76,1,72,2.5,69]],
    ["maj9",34,[46,53,57,60,62],[0,65,2,69,3,72,4,74,5,72]],
    ["m9",43,[50,53,57,58,62],[0,70,1.5,69,2,67]],
    ["7",36,[48,52,58,60,67],[0,64,1,67,2,70]],
    ["maj9",41,[48,53,57,64,67],[0,69,2,67,3,65]]
  ],
  "sunday-coffee":[
    ["m9",38,[53,60,64,69],[0,69,2/3,72,5/3,76]],
    ["13",43,[53,59,64,69],[0,76,2/3,74,5/3,71]],
    ["maj9",36,[52,59,62,67],[0,72,1,71,5/3,67,8/3,64]],
    ["m7",40,[50,55,59,64],[0,67,2/3,71]],
    ["9",45,[49,55,59,64],[0,73,2/3,76]],
    ["m9",38,[53,60,64,69],[0,77,2/3,76,1,72]],
    ["13",43,[53,59,64,69],[0,71,2/3,69,1,65]],
    ["maj9",36,[52,59,62,67],[0,64,2/3,67,1,71,5/3,72]]
  ],
  "paper-moons":[
    ["add9",45,[52,57,61,64,71],[0,73,1,71,2,69]],
    ["maj7",38,[50,57,61,66],[0,66,1.5,69]],
    ["/C♯",37,[49,52,57,64],[0,64]],
    ["add9",38,[50,57,62,64,66],[0,66,1,69]],
    ["",45,[52,57,61,64],[0,73]],
    ["7",40,[52,56,59,62],[0,74,1,71,2,68]],
    ["",45,[52,57,61,64],[0,69]],
    ["7/G♯",44,[50,56,59,64],[0,68,1,64]],
    ["add9",45,[52,57,61,64,71],[0,61,1,64,1.5,69]]
  ],
  "tidal-glass":[
    ["maj9",44,[51,55,60,67,70],[0,79,1.5,75,3,70,4,72]],
    ["m7",43,[50,53,58,62],[0,77,1.5,74,2,70]],
    ["m9",41,[48,51,55,56,63],[0,75,1,72]],
    ["9",34,[50,56,60,65],[0,72,1,74,2,68,3,65,4.5,62]],
    ["maj9",39,[51,58,62,65,67],[0,67,1,70,2,77,3,75]]
  ],
  "electric-bloom":[
    ["add9",45,[52,57,59,61],[0,73,.5,76]],
    ["",47,[51,54,59,63],[0,75,.5,78]],
    ["add9",40,[52,59,64,66,68],[0,76,1,71,1.75,76,2.5,78,3,80]],
    ["m7",44,[51,54,59,63],[0,78,.75,75,1.5,71]],
    ["maj7",45,[52,56,61,64],[0,73,.75,76,1.5,80]],
    ["",47,[54,59,63,66],[0,78,.75,75,1.5,71]],
    ["m7",37,[52,56,59,61],[0,73,.5,71]],
    ["7",35,[51,57,59,66],[0,69,.5,66]],
    ["add9",40,[52,59,64,66,68],[0,68,.5,71,1,76]]
  ]
};
const sharpNames=["C","C♯","D","D♯","E","F","F♯","G","G♯","A","A♯","B"];
const flatNames=["C","D♭","D","E♭","E","F","G♭","G","A♭","A","B♭","B"];
const pc=n=>(n%12+12)%12;
export const pitchName=(m,colour)=>(colour?.flats?flatNames:sharpNames)[pc(m)];
const register=(n,l,h)=>{while(n<l)n+=12;while(n>h)n-=12;return n;};
export function colour(id,step,shift,octave,simplify) {
  const row=songs[id]?.[step.index];
  if(!row)return null;
  const [suffix,bass,inside,tune]=row;
  const root=step.chord.match(/^[A-G][♭♯]?/)[0];
  const rootMidi=Math.round(69+12*Math.log2(step.notes[0]/440));
  const map={flats:root.includes("♭") || (!root.includes("♯") &&
    (["after-rain","tidal-glass"].includes(id) || ["F","C7","Gm","Dm","Fm"].includes(step.chord)))};
  const slash=suffix.includes("/") && suffix!=="6/9";
  const label=root+(slash?suffix.split("/")[0]+"/"+pitchName(bass+shift,map):suffix);
  // Move each voicing as a unit. Folding individual notes can collapse
  // octave doublings, or put a close interval down in the bass.
  const offset=shift+12*octave;
  let bottom=register(bass+offset,29,55);
  let inner=offset;
  while(inside[0]+inner<Math.max(45,bottom+3))inner+=12;
  while(inside.at(-1)+inner>87)inner-=12;
  let mid=inside.map(n=>n+inner);
  const line=songs[id].flatMap(row=>row[3].filter((_,i)=>i%2));
  let top=offset;
  while(Math.min(...line)+top<49)top+=12;
  while(Math.max(...line)+top>95)top-=12;
  let melody=tune.map((n,i)=>i%2?n+top:n);
  // Simpler shapes still get a band and playable keys, with the extended
  // tones taken out. The top line moves to the nearest remaining note.
  if(simplify){
    bottom=register(rootMidi,35+6*octave,46+6*octave);
    mid=[0,7,12,step.major?16:15].map(n=>bottom+12+n);
    melody=melody.map((n,i)=>i%2?closest(n,mid):n);
  }
  return {id,label:simplify?step.chord:label,bass:bottom,mid,melody,...map,rootMidi,
    tones:[...new Set([bottom,...mid].map(n=>pitchName(n,map)))]};
}
function closest(midi,notes){
  const pcs=new Set(notes.map(pc));
  for(let d=0;d<=6;d++)for(const m of [midi-d,midi+d])if(pcs.has(pc(m)))return m;
  return midi;
}

// Keep the colour tones in the backing. The solo line uses an open subset
// with no adjacent semitones, so even a fast sweep can ring across keys.
export function choices(step) {
  const {mid,bass,rootMidi}=step.colour;
  const root=pc(rootMidi);
  const tones=new Set([bass,...mid].map(pc));
  const selected=new Set();
  for(const delta of [0,step.major?4:3,7,10,2,9,11,5,8,1,6]){
    const n=pc(root+delta);
    if(tones.has(n)&&!selected.has(pc(n-1))&&!selected.has(pc(n+1)))selected.add(n);
  }
  const keys=[];
  for(let n=62;n<=101 && keys.length<6;n++)if(selected.has(pc(n)))keys.push(n);
  return keys;
}
