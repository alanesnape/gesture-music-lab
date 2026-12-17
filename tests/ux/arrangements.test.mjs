import test from "node:test";
import assert from "node:assert/strict";
import { generateLocal, genreNames, moodNames } from "../../assets/lab/generator.js";
import { arrange, customTemplate } from "../../assets/lab/arrange.js";
import { chordText, itemFor, validItem, initial } from "../../assets/lab/library.js";
import { makeProject } from "../../assets/lab/projects.js";
import { templates } from "../../assets/lab/catalog.js";
import { resolve } from "../../assets/lab/router.js";

test("All styles and difficulty levels produce playable, timed accompaniment",()=>{
  for(const genre of genreNames)for(const mood of moodNames)
    for(const difficulty of ["Easy","Intermediate"])for(let iteration=0;iteration<4;iteration++){
      const song=generateLocal({genre,mood,difficulty,duration:30},iteration);
      const score=arrange(song,initial(song));
      const time=score.steps.reduce((ms,step)=>ms+step.durationMs,0);
      assert.ok(Math.abs(time-30000)<60000/song.bpm);
      assert.ok(score.steps.every(s=>s.colour.melody.every(Number.isFinite)&&
        s.notes.length>=3&&s.notes.every(Number.isFinite)&&s.beats>0));
      assert.equal(chordText(customTemplate(chordText(song))),chordText(song));
      assert.ok(validItem(itemFor(song,initial(song))));
    }
});
test("Template copies retain credits and own their settings, notes and timing",()=>{
  for(const song of templates){
    const source=structuredClone(song);
    const p=makeProject(song);
    p.song.beats[0][0]=8;p.song.phrases[0][0]="C";p.settings.shift=4;
    assert.deepEqual(song,source);assert.equal(p.song.source,song.source);
  }
});
test("Legacy hashes and unrecognized paths land on working destinations",()=>{
  for(const [hash,path] of [["","explore"],["#home","explore"],["#messages","studio"],
    ["#free","create/free"],["#rhythm","perform/blue-hour"],["#take/xyz","take/xyz"],
    ["#unknown","explore"],["#edit/<x>","explore"],["#constructor","explore"]]){
    assert.equal(resolve(hash).path,path);
  }
});
