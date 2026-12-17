import {drawPreview} from "./ghost.js?v=next1";

// Only describe the part of the pose the player needs to change.
// The two diagrams still show the complete shapes, including the wrist.
const leftNames=["","index only","index + middle","three fingers","four fingers","open hand","index + little","thumb, index + little"];
const rightNames=["","index only","index + middle","three fingers","four fingers"];
function fingerChange(a,b,side){
  const was=a[side+"Fingers"],now=b[side+"Fingers"];
  const add=now.filter(x=>!was.includes(x)),lower=was.filter(x=>!now.includes(x));
  const label=side==="left"?"Left":"Right";
  if(!add.length&&!lower.length)return "";
  if(add.length+lower.length===1){
    const finger=add[0]||lower[0];
    return (add.length?"Lift ":"Tuck ")+side+" "+finger+(finger==="thumb"?"":" finger");
  }
  if(side==="left" && b.degree===5)return "Open left hand";
  return label+" · "+(side==="left"?leftNames[b.degree]:rightNames[b.voicing]);
}
export function changeInstruction(a,b){
  const l=fingerChange(a,b,"left"),r=fingerChange(a,b,"right");
  const wrist=a.major===b.major?"":b.major?"center wrist":"wrist right";
  const left=wrist?(l?"Left · "+leftNames[b.degree]+", "+wrist:"Left · "+wrist):l;
  if(left&&r)return left+" / Right · "+rightNames[b.voicing];
  return left||r||"Keep both hands in place";
}

export function changeMarkup(){
  return `<div id="changeCue" hidden>
    <div class="change-ring" aria-hidden="true">
      <svg viewBox="0 0 52 52"><circle cx="26" cy="26" r="23"/><circle id="changeArc" cx="26" cy="26" r="23" pathLength="1"/></svg>
      <b id="changeNumber"></b><small id="changeUnit"></small>
    </div>
    <canvas role="img" id="changePair"></canvas>
    <div class="change-copy">
      <div><b id="changeLabel"></b><strong id="changeName"></strong><span id="changeBeats"></span></div>
      <span id="changeAction"></span>
    </div>
    <div id="changeThen"><span>Then <b id="thenName"></b></span><canvas role="img" id="thenPair"></canvas></div>
  </div>`;
}
const set=(el,text)=>{if(el.textContent!==text)el.textContent=text;};
export function changeCue(station,clock){
  const $=id=>station.querySelector("#"+id),stage=$("stage");
  const panel=$("changeCue"),label=$("changeLabel"),name=$("changeName"),beats=$("changeBeats"),action=$("changeAction");
  const number=$("changeNumber"),unit=$("changeUnit"),arc=$("changeArc");
  const pair=$("changePair"),then=$("changeThen"),afterPair=$("thenPair");
  let last=null,painted="",armed=false;
  function hide(){panel.hidden=true;last=null;painted="";delete stage.dataset.prepared;}
  function show(s){
    if(!s.step){hide();return;}
    const count=s.beat<0;
    const goal=count?s.step:s.next;
    const after=goal&&clock.bars[s.index+(count?1:2)]?.step;
    const end=!goal;
    const remain=count?-s.beat:s.remaining;
    const within=s.phase==="playing" && remain<=2;
    const ready=s.phase==="playing" && s.prepared && !!goal;
    panel.hidden=false;
    const variant=ready?"ready":within?"soon":"waiting";
    if(panel.dataset.state!==variant)panel.dataset.state=variant;
    if(armed!==ready||stage.dataset.prepared===undefined){
      stage.dataset.prepared=String(ready);armed=ready;
    }
    const key=s.index+"-"+count;
    if(last!==key){
      last=key;painted="";
      const target=goal||s.step;
      set(name,target.chord);
      set(beats,target.beats+(target.beats===1?" beat":" beats"));
      then.hidden=!after;
      if(after){
        set($("thenName"),after.chord);
        drawPreview(afterPair,after,goal,"later");
      }
      panel.dataset.end=String(end);
    }
    const tint=ready?"ready":end?"end":"next";
    if(painted!==tint){
      painted=tint;
      const target=goal||s.step;
      drawPreview(pair,target,count||end?null:s.step,tint);
      set(action,ready?"Hold for the beat":count?"Set both hands for the first beat":end?"Let the last chord ring":changeInstruction(s.step,goal));
    }
    set(label,count?"Start":end?"Finish":ready?"✓ Ready":s.held>=.7&&within?"Set up":"Next");
    const n=Math.max(1,Math.ceil(remain));
    const short=remain<=.5&&s.beats%1&&!count;
    set(number,short?"½":String(n));
    set(unit,short||n===1?"beat":"beats");
    arc.style.strokeDashoffset=String(1-Math.min(1,remain/(count?4:s.beats)));
    const finalBeat=String(remain<=1&&s.phase==="playing");
    if(panel.dataset.last!==finalBeat)panel.dataset.last=finalBeat;
  }
  return {show,hide};
}
