import { escapeHTML as esc, chordText, itemFor, tones, initial, templateById } from "./library.js";
import { arrange, customTemplate } from "./arrange.js";
import { mountStage } from "./stage.js?v=next1";
import { mountRecording } from "./recording.js?v=next1";
import { mountFreeChords } from "./free-play.js";
import { makeProject } from "./projects.js";
import { speeds } from "./preferences.js";
import { icon } from "./icons.js?v=studio-ui1";

// Adapt recorded v1 sessions and local v2 snapshots without changing the
// private sync format. A retake never edits a source arrangement in place.
export function projectForRetake(session) {
  if(session.free)return null;
  const old=session.project;
  const song=old?.song||(session.songId==="custom"?customTemplate(session.chords):templateById(session.songId));
  if(!song||chordText(song)!==session.chords||!Object.hasOwn(tones,session.tone))throw Error("Unavailable score");
  const settings={...initial(song),...session.settings,tone:session.tone};
  if(session.rhythm && speeds.includes(session.speed))settings.rate=session.speed;
  arrange(song,settings);
  return makeProject(song,settings,{name:old?.name,guide:old?.guide,theme:old?.theme,
    rootId:old?.rootId,parentId:old?.uid});
}

export function beginPerformance(ctx,source,previous,onResult) {
  const {main,signal,library,projects,notify}=ctx;
  const project=source?structuredClone(source):null;
  const free=!project, title=free?"Free Play":project.name;
  const score=free?null:arrange(project.song,project.settings);
  let playing=project, applyFreeChords;
  const tone=previous?.tone||(free?ctx.sketch?.tone||library.freeTone:project.settings.tone);
  document.title=title+" · GestureLab";
  main.innerHTML=`<div class="stage-bar">
    <button class="link" id="leave-performance">${icon("ChevronLeft",18)}Exit</button>
    <h1>${esc(title)}</h1>
    <span id="stage-voice" role="status">Sound off</span></div><div id="player"></div>`;
  const player=main.querySelector("#player");
  const leave=main.querySelector("#leave-performance");
  const status=()=>player.querySelector("#capture-slot")?.dataset.state;
  leave.onclick=()=>{
    if(status()==="recording"){
      ctx.dialog("Finish recording?",'<p>Stop to review this take. It will stay private.</p><div class="actions"><button class="btn" data-action="close">Keep Playing</button><button class="btn primary" id="finish-take">Stop & Review</button></div>');
      ctx.sheet.querySelector("#finish-take").onclick=()=>{ctx.sheet.close();player.querySelector("#rec-toggle").click();};
    }else if(status()==="finishing")notify("Saving your recording…");
    else ctx.back(free?"create":"explore");
  };
  window.addEventListener("beforeunload",e=>{
    if(["recording","finishing"].includes(status())){e.preventDefault();e.returnValue=true;}
  },{signal});
  if(project)projects.markOpened(project);
  let played=false;
  const heard=()=>{
    if(played||free||!player.isConnected)return;
    played=true;
    projects.markPlayed(project);
    const item=itemFor(project.song,project.settings);
    item.name=title;
    library.recent=[item,...library.recent.filter(r=>r.id!==item.id||r.chords!==item.chords)].slice(0,8);
    ctx.persist();
  };
  for(const type of ["gesturelab:manual-chord","gesturelab:preview"])
    document.addEventListener(type,heard,{signal});
  return mountStage(player,score,{
    storageKey:ctx.storageKey, freePlay:free, tone, key:previous?.key||ctx.sketch?.key||"C",
    rate:project?.settings.rate??1,
    guideMode:previous?.guideMode==="self"?"self":project?.guide||"free",
    theme:free?"camera":project.theme||"starfield",
    applyChords:()=>applyFreeChords(),
    onKey:free?null:key=>{
      if(!project||status()!=="idle"||key===score.mappingKey)return;
      const notes=["C","Db","D","Eb","E","F","Gb","G","Ab","A","Bb","B"];
      if(!notes.includes(key))return;
      const difference=notes.indexOf(key)-notes.indexOf(score.mappingKey);
      let shift=project.settings.shift+difference;
      if(shift>12)shift-=12;if(shift< -12)shift+=12;
      const transposed=makeProject(project.song,{...project.settings,shift},{
        parentId:project.uid,rootId:project.rootId,name:project.name,guide:project.guide,theme:project.theme
      });
      ctx.play(transposed);
    },
    onRate:value=>{if(playing)playing.settings.rate=value;},
    onMode:value=>{if(playing&&value!=="self")playing.guide=value;},
    onComplete:()=>notify("You played every chord."),
    onReady(controller){
      const {station}=controller;
      const selector=station.querySelector("#toneSelect");
      if(free) {
        const saved = previous?.free && previous.songId==="custom" && previous.project?.song;
        const sketch = saved ? {text:chordText(saved),key:saved.mappingKey,bpm:saved.bpm} : ctx.sketch;
        applyFreeChords=mountFreeChords(controller,sketch,next=>{playing=next;},saved && previous.guideMode==="free");
      }
      selector.addEventListener("change",()=>{
        if(playing)playing.settings.tone=selector.value;
        if(free){library.freeTone=selector.value;ctx.persist();}
      },{signal});
      const state=main.querySelector("#stage-voice");
      const indicate=()=>{
        const display=station.querySelector("#stage").dataset;
        const recording=status()==="recording";
        state.textContent=recording?"Recording":display.audio==="running"?"Sound on":"Sound off";
        state.classList.toggle("is-live",display.audio==="running");
        state.classList.toggle("is-recording",recording);
      };
      document.addEventListener("gesturelab:session",indicate,{signal});
      station.addEventListener("recordingchange",indicate,{signal});
      indicate();
      mountRecording(controller,{
        title,freePlay:free,restore:previous?.record,notify,
        session:()=>({
          free,songId:playing?.song.id||null,chords:playing?chordText(playing.song):"",
          settings:playing?{...playing.settings}:null,tone:selector.value,
          key:station.querySelector("#keySelect").selectedOptions[0].dataset.note,
          ...(playing?{project:makeProject(playing.song,playing.settings,playing)}:{})
        }),
        onResult
      });
    }
  });
}
