// V2 supplies the audio clock. Feedback and guides use a separate surface
// which is never passed to the recorder.
import { GhostGuide } from "../../src/engine/ghost/index.js";
import { cueImage, cues, slotCenter } from "./cues.js";

function leftTip({selection, step}) {
  if (!selection) return "Show your left palm.";
  if (selection.slot === step.slot) return step.chord + " ready";
  const goal = slotCenter(step.slot, step.slots);
  const dx = goal.x - selection.x, dy = goal.y - selection.y;
  if (Math.hypot(dx,dy) < .04) return "Hold still over " + step.chord + ".";
  const direction = Math.abs(dx) > Math.abs(dy) ? dx < 0 ? "left" : "right" : dy < 0 ? "up" : "down";
  return `Move ${direction} to ${step.chord}.`;
}

function tip(element, message, ready) {
  if (element.textContent !== message) element.textContent = message;
  if (element.dataset.ready !== String(ready)) element.dataset.ready = String(ready);
}

// Tile labels sit at the actual hit centers. The marker tracks the palm, even
// while the instrument waits for a stable selection across a tile boundary.
export function drawTiles(canvas, labels, {step, selection}) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width, h = canvas.height;
  const d = w / (canvas.clientWidth || w);
  const width = Math.min(76*d, .42*w/Math.min(4,step.slots) - 4*d);
  const height = Math.min(38*d, .56*h/Math.ceil(step.slots/4) - 4*d);
  if (!w || !h || width <= 0 || height <= 0) return;
  ctx.save();
  ctx.resetTransform();
  ctx.font = `600 ${Math.min(height*.48, 17*d)}px system-ui`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  let overLabel=false;
  labels.forEach((name, slot) => {
    const point = slotCenter(slot, step.slots);
    const x = point.x*w, y = point.y*h;
    const target = slot === step.slot, held = slot === selection?.slot;
    // Inside a tile its selection color provides feedback. Drawing a second
    // ring over the name can obscure accidentals and chord quality.
    if (selection && Math.abs(selection.x-x/w)*w <= width/2 &&
        Math.abs(selection.y-y/h)*h <= height/2) overLabel=true;
    ctx.beginPath();
    ctx.roundRect(x-width/2, y-height/2, width, height, 10*d);
    ctx.fillStyle = target ? held ? "#95ffdb" : "#b6e4ff" : "#081e32ba";
    ctx.fill();
    ctx.lineWidth = (target || held ? 2 : 1)*d;
    ctx.strokeStyle = held ? "#95ffdb" : target ? "#fff" : "#b6e4ff88";
    ctx.stroke();
    ctx.fillStyle = target ? "#08243e" : "#fff";
    ctx.fillText(target ? step.chord : name, x, y, width*.85);
  });
  if (selection && !overLabel) {
    ctx.beginPath();
    ctx.arc(selection.x*w, selection.y*h, 12*d, 0, 2*Math.PI);
    ctx.lineWidth = 5*d;
    ctx.strokeStyle = "#08243eae";
    ctx.stroke();
    ctx.lineWidth = 2*d;
    ctx.strokeStyle = selection.slot === step.slot ? "#95ffdb" : "#fff";
    ctx.stroke();
  }
  ctx.restore();
}

function previews(station, signal) {
  const canvases = ["#gsUpcoming","#gsLiveUpcoming"].map(id => station.querySelector(id));
  let revision = 0;
  return (step, next) => {
    const current = ++revision;
    for (const canvas of canvases) {
      canvas.hidden = !next;
      canvas.width = 220;
      canvas.height = 104;
      if (!next) continue;
      const text = cues(next);
      canvas.setAttribute("aria-label", `Next ${next.chord}. Left hand, ${text.left}. Right hand, ${text.right}.`);
    }
    if (!next) return;
    ["left","right"].forEach((side, i) => {
      const image = new Image();
      image.onload = () => {
        if (signal.aborted || current !== revision) return;
        for (const canvas of canvases) canvas.getContext("2d").drawImage(image, i*116, 0, 104, 104);
      };
      image.src = cueImage(next, side);
    });
  };
}

export function drawPreview(canvas, step) {
  const revision = String(Number(canvas.dataset.revision || 0) + 1);
  canvas.dataset.revision = revision;
  canvas.width = 220;
  canvas.height = 104;
  const hint = cues(step);
  canvas.setAttribute("aria-label", step.chord+". Left hand, "+hint.left+". Right hand, "+hint.right+".");
  ["left","right"].forEach((side, i) => {
    const image = new Image();
    image.onload = () => {
      if (canvas.dataset.revision === revision && canvas.isConnected)
        canvas.getContext("2d").drawImage(image, i*116, 0, 104, 104);
    };
    image.src = cueImage(step,side);
  });
}

export function ghostLayer(station,signal,score,freePlay=false) {
  const $ = id => station.querySelector("#"+id);
  const layer=$("ghost-layer"), stage=$("stage");
  const preview=freePlay?null:previews(station,signal);
  const engine=new GhostGuide({steps:[{...score.steps[0],gesture:"pinch"}],
    bpm:score.bpm,target:{x:.245,y:.60}});
  engine.start(0);
  const anchors=[$("gsLeft"),$("gsRight")];
  let step=null, diagrams=[];
  function drawIdle(w,h,d,snapshot,reducedMotion){
    const ctx=layer.getContext("2d");
    ctx.clearRect(0,0,w,h);
    const origin=layer.getBoundingClientRect();
    const pulse=!reducedMotion && snapshot?.phase==="playing" ?
      1+.035*Math.cos(snapshot.beat*Math.PI*2) : 1;
    diagrams.forEach((image,i)=>{
      if(!image.complete || !image.naturalWidth)return;
      const rect=anchors[i].getBoundingClientRect();
      const size=Math.min(rect.width,rect.height)*pulse;
      if(size>0)ctx.drawImage(image,(rect.left-origin.left+(rect.width-size)/2)*d,
        (rect.top-origin.top+(rect.height-size)/2)*d,size*d,size*d);
    });
  }
  return {
    show(target,next) {
      step=target || null;
      if(freePlay)return;
      diagrams=step?["left","right"].map(side=>{
        const image=new Image();
        image.src=cueImage(step,side);
        return image;
      }):[];
      preview(step,next);
    },
    observe(observation) {
      if(step)engine.observe(observation);
    },
    render(time,selection,labels,snapshot,reducedMotion) {
      const assist=stage.dataset.assistance==="assisted";
      const live=stage.dataset.camera==="live";
      layer.hidden=freePlay ? !step || !live : !step && !(assist && live);
      if(layer.hidden)return;
      const d=Math.min(2,devicePixelRatio||1);
      const w=Math.round(layer.clientWidth*d),h=Math.round(layer.clientHeight*d);
      if(layer.width!==w || layer.height!==h){layer.width=w;layer.height=h;}
      if(!live)return drawIdle(w,h,d,snapshot,reducedMotion);
      const state=engine.snapshot(time);
      if(assist){
        layer.getContext("2d").clearRect(0,0,w,h);
        drawTiles(layer,labels,{step:snapshot?.step ?? {slot:-1,slots:labels.length},selection});
        return;
      }
      if(snapshot){
        state.beat=Math.max(0,snapshot.beat);
        state.selfPaced=false;
        state.stepProgress=snapshot.beats ? snapshot.within/snapshot.beats : 0;
      }
      state.step={...step,gesture:"pinch"};
      engine.draw(layer,state,{reducedMotion:reducedMotion || snapshot?.phase==="paused"});
      drawTiles(layer,labels,{step,selection});
      tip($("gsLeftTip"),leftTip({step,selection}),selection?.slot===step.slot);
      const held=snapshot?.matching && snapshot.source==="hand" && step===snapshot.step;
      tip($("gsRightTip"),held ? "Keep your pinch steady." : state.hint,held || state.ready);
    }
  };
}
