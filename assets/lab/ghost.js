// Presentation only. The dry picture and synth graph never read this canvas.
// Coordinates follow the mirrored aspect-fit frame in assets/visuals.js.
import { wristTilt } from "../music.js";

const names = ["thumb", "index", "middle", "ring", "little"];
const clamp = (x, low, high) => Math.min(high, Math.max(low, x));

export function handFeedback(hand, side, step) {
  const wanted = step[side + "Fingers"];
  if (!hand?.[20]) return { match:false, tip:"Show your palm", raised:[] };
  const raised = names.filter((name, i) => {
    if (!i) return side === "left" ? hand[4].x < hand[3].x : hand[4].x > hand[3].x;
    return hand[4 + i*4].y < hand[2 + i*4].y;
  });
  const missing = wanted.find(name => !raised.includes(name));
  const extra = raised.find(name => !wanted.includes(name));
  const tilt = side === "left" && (wristTilt(hand,"Left") >= 0) !== step.major;
  const finger = name => name === "thumb" ? name : name + " finger";
  const tip = extra ? "Tuck your " + finger(extra)
    : missing ? "Raise your " + finger(missing)
    : tilt ? step.major ? "Center your wrist" : "Shift your wrist right"
    : "Shape ready";
  return { match:!missing && !extra && !tilt, tip, raised };
}

export function locateHand(hand, frame, previous) {
  if (!hand?.[20] || !frame.width || !frame.height) return null;
  const {x, y, width, height} = frame;
  const pt = i => ({x:x + (1 - hand[i].x)*width, y:y + hand[i].y*height});
  const wrist = pt(0), index = pt(5), middle = pt(9), pinky = pt(17);
  // Use palm length and breadth. Extending a finger must not grow the target.
  const length = Math.hypot(wrist.x - middle.x, wrist.y - middle.y);
  const breadth = Math.hypot(index.x - pinky.x, index.y - pinky.y);
  const span = Math.min(height*.82, width*.68);
  const size = clamp(length*1.55 + breadth*.72, Math.min(span,65), span);
  // Dampen jitter at rest, but catch up quickly on a deliberate move.
  const travel=previous?Math.hypot(wrist.x-previous.x,wrist.y-previous.y):0;
  const weight=clamp(.43+travel/Math.max(1,size),.43,.94);
  const smooth=(key,v)=>previous?previous[key]+(v-previous[key])*(key==="size"?.42:weight):v;
  return { x:smooth("x",wrist.x), y:smooth("y",wrist.y), size:smooth("size",size) };
}

export function fitFrame(w, h, videoWidth, videoHeight) {
  const scale = videoWidth && videoHeight ? Math.min(w/videoWidth, h/videoHeight) : 1;
  const width = videoWidth ? videoWidth*scale : w, height = videoHeight ? videoHeight*scale : h;
  return { x:(w-width)/2, y:(h-height)/2, width, height };
}

// A continuous palm silhouette. Left little, ring, middle and index from left
// to right, followed by the thumb. Curling a finger shortens its contour and
// adds an inward fold. Mirror the entire model for the opposite hand.
const fingers = [
  ["little", 35, 111, 18, 57, 10],
  ["ring", 60, 96, 50, 24, 11.4],
  ["middle", 86, 91, 85, 10, 12],
  ["index", 112, 97, 120, 23, 11.5]
];
function silhouette(raised) {
  const path = new Path2D("M52 207 C52 188 39 178 32 157 Q26 138 25 111");
  for (const [name,x,y,tipX,tipY,r] of fingers) {
    const up = raised.includes(name), u = up ? tipX : x - 1, v = up ? tipY + r : y - 3;
    path.quadraticCurveTo(x-r, y+4, x-r, y);
    path.bezierCurveTo(x-r, y-3, u-r, v+9, u-r, v);
    path.bezierCurveTo(u-r, v-r*1.37, u+r, v-r*1.37, u+r, v);
    path.bezierCurveTo(u+r,v+10,x+r,y-1,x+r,y+4);
    path.quadraticCurveTo(x+r+1.2,y+10,x+r+3,y+5);
  }
  if (raised.includes("thumb")) {
    path.bezierCurveTo(128,119,131,124,140,113);
    path.bezierCurveTo(155,92,163,83,172,89);
    path.bezierCurveTo(183,97,167,112,156,134);
    path.bezierCurveTo(145,161,111,180,110,207);
  } else {
    path.bezierCurveTo(142,112,138,134,134,148);
    path.bezierCurveTo(129,169,111,179,110,207);
  }
  path.quadraticCurveTo(82,212,52,207);
  path.closePath();
  return path;
}
const silhouettes = new Map();
function draw(ctx, side, step, pos, feedback, small = false) {
  const left = side === "left", raised = step[side + "Fingers"];
  const minor = left && !step.major, scale = pos.size / 215;
  const key = raised.join(".");
  if (!silhouettes.has(key)) silhouettes.set(key, silhouette(raised));
  const outline = silhouettes.get(key);
  const hue = feedback?.hint ? "255, 201, 110" : feedback?.match ? "88, 239, 190" : "114, 195, 255";
  const line = (color, size) => { ctx.strokeStyle = color; ctx.lineWidth = size; };
  ctx.save();
  ctx.translate(pos.x, pos.y);
  if (minor) ctx.rotate(-.32);
  ctx.scale(left ? scale : -scale, scale);
  ctx.translate(-81,-201);
  ctx.lineCap = ctx.lineJoin = "round";
  const fill = ctx.createLinearGradient(20,12,100,215);
  fill.addColorStop(0, "rgba("+hue+",.42)");
  fill.addColorStop(1, "rgba("+hue+",.06)");
  ctx.fillStyle = fill;
  ctx.fill(outline);
  // The dark keyline under the dashes also works against bright video.
  if (!small) {
    ctx.save();
    ctx.clip(outline);
    for (const [name,x,y,u,v,r] of fingers) {
      if (raised.includes(name)) {
        const light = ctx.createLinearGradient(u,v,x,y+18);
        light.addColorStop(0, "rgba("+hue+",.68)");
        light.addColorStop(1, "rgba("+hue+",0)");
        ctx.beginPath();
        ctx.moveTo(x,y+12); ctx.lineTo(u,v+r);
        ctx.lineWidth = 2*r - 3;
        ctx.strokeStyle = light;
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.moveTo(x-r+1,y+2);
        ctx.bezierCurveTo(x-r,y+26,x+r-2,y+29,x+r-1,y+5);
        line("#d7ecff9e",1.5/scale); ctx.stroke();
      }
    }
    if (!raised.includes("thumb")) {
      ctx.beginPath();
      ctx.moveTo(126,108);
      ctx.bezierCurveTo(115,111,98,117,85,125);
      ctx.bezierCurveTo(74,133,80,146,99,143);
      ctx.quadraticCurveTo(109,142,120,143);
      ctx.fillStyle = "#6b91b98c"; ctx.fill();
      line("#e2f4ffaf",1.3/scale); ctx.stroke();
    }
    ctx.restore();
  }
  const dash = clamp(scale,.6,1.2);
  if (!small) ctx.setLineDash([6.7*dash/scale,5*dash/scale]);
  line("#071a30b8",(small?2.1:3.6)/scale); ctx.stroke(outline);
  line(feedback?.hint ? "#ffdc93" : feedback?.match ? "#abffe7" : "#e8f6ff",(small?1.35:1.9)/scale); ctx.stroke(outline);
  ctx.setLineDash([]);
  if (!small) {
    const tips = [...fingers.map(([name,,,u,v,r])=>[name,u,v+r]), ["thumb",166,98]];
    for (const [name,x,y] of tips) if (raised.includes(name)) {
      const correct = feedback?.raised.includes(name);
      ctx.beginPath(); ctx.arc(x,y,5.3,0,Math.PI*2);
      ctx.shadowBlur=10; ctx.shadowColor=correct?"#62ffc1":"#78bcff";
      ctx.fillStyle = correct?"#72ffca":"#f6fbff"; ctx.fill();
      ctx.shadowBlur=0;
      line("#17375b9e",.8/scale);ctx.stroke();
    }
  }
  ctx.restore();
  if (minor) {
    ctx.save();
    ctx.translate(pos.x,pos.y);
    ctx.scale(scale,scale);
    ctx.beginPath();
    ctx.moveTo(37,-1);ctx.quadraticCurveTo(58,-1,76,-13);
    ctx.moveTo(63,-15);ctx.lineTo(76,-13);ctx.lineTo(72,0);
    ctx.lineCap=ctx.lineJoin="round";
    line("#091426bd",(small?2.6:5)/scale);ctx.stroke();
    line("#a6e2ff",(small?1.2:2.4)/scale);ctx.stroke();
    ctx.restore();
  }
}

const sides = ["left","right"];
function brush(canvas, w, h) {
  const ratio=canvas.id==="featured-pose"||canvas.closest(".performance-demo")?Math.max(1,canvas.clientWidth/w):1;
  const dpr = Math.min(2, window.devicePixelRatio || 1)*ratio;
  const ctx=canvas.getContext("2d"), width=Math.round(w*dpr), height=Math.round(h*dpr);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width=width; canvas.height=height;
  }
  ctx.setTransform(dpr,0,0,dpr,0,0);
  ctx.clearRect(0,0,w,h);
  return ctx;
}

// The hand which changes is highlighted. Leave the other hand visible
// so that a player can prepare both positions without reading the text.
export function drawPreview(canvas,step,old,tint){
  const ctx=brush(canvas,136,72);
  for(const side of sides){
    const changed=!old || (side==="left"
      ? old.degree!==step.degree || old.major!==step.major
      : old.voicing!==step.voicing);
    ctx.globalAlpha=changed||tint==="ready"?1:.57;
    draw(ctx,side,step,{x:side==="left"?35:102,y:66,size:65},
      {hint:changed&&tint==="next",match:tint==="ready"},true);
  }
  ctx.globalAlpha=1;
  canvas.setAttribute("aria-label",step.chord+". Left "+step.left+". Right "+step.right+".");
}

export function ghostLayer(station, signal) {
  const $ = id => station.querySelector("#"+id);
  const layer=$("ghost-layer"), video=$("webcam"), stage=$("stage");
  let step, positions = {}, latest, pending = 0;
  const lastSeen={left:0,right:0};
  function render() {
    if (!step || signal.aborted) return;
    const w=layer.clientWidth, h=layer.clientHeight;
    if (!w || !h) return;
    const ctx = brush(layer,w,h);
    const live = stage.dataset.camera === "live";
    const box=live ? null : layer.getBoundingClientRect();
    for (const side of sides) {
      const left=side==="left";
      const anchor = live ? null : $(left?"gsLeft":"gsRight").getBoundingClientRect();
      const hasSlot = !live && anchor.height > 0;
      const size = hasSlot ? Math.min(anchor.width*1.06,anchor.height) : Math.min(h*.44,w*.29);
      const hint = handFeedback(live && latest?.[side], side, step);
      const fallback = {
        x:hasSlot ? anchor.left-box.left+anchor.width/2 : w*(left ? .28 : .72),
        y:hasSlot ? anchor.top-box.top+anchor.height*.5+size*.44 : h*.50+size*.41,
        size
      };
      const pos=live && positions[side] || fallback;
      draw(ctx,side,step,pos,hint);
      const status = $(left ? "gsLeftTip" : "gsRightTip");
      if (status.textContent !== hint.tip) status.textContent=hint.tip;
      if (status.dataset.ready !== String(hint.match)) status.dataset.ready = String(hint.match);
    }
  }
  function schedule() {
    if (pending) return;
    pending = requestAnimationFrame(()=>{pending=0;render();});
  }
  const sizes = new ResizeObserver(schedule);
  for (const item of [stage,$("gsLeft"),$("gsRight"),$("gsLeftCue"),$("gsRightCue")]) sizes.observe(item);
  const camera = new MutationObserver(()=>{
    positions = {}; latest = null;
    schedule();
  });
  camera.observe(stage,{attributes:true,attributeFilter:["data-camera"]});
  signal.addEventListener("abort",()=>{
    sizes.disconnect();camera.disconnect();cancelAnimationFrame(pending);
  },{once:true});
  return {
    show(current, next) {
      step=current;
      layer.hidden=!step;
      if (!current) {
        latest = null; positions = {};
        brush(layer,1,1);
      }
      for (const id of ["gsUpcoming","gsLiveUpcoming"]) {
        const c=$(id);
        c.hidden=!next;
        if (next) {
          const ctx=brush(c,110,52);
          draw(ctx,"left",next,{x:26,y:47,size:46},null,true);
          draw(ctx,"right",next,{x:83,y:47,size:46},null,true);
          c.setAttribute("aria-label","Next "+next.chord+". Left "+next.left+". Right "+next.right+".");
        }
      }
      schedule();
    },
    update(frameData) {
      if (!step || stage.dataset.camera !== "live") return;
      // Hold the visual outline over a single missing sample. These
      // positions are never read by the judge or the instrument.
      const frame=fitFrame(layer.clientWidth,layer.clientHeight,video.videoWidth,video.videoHeight);
      latest ||= {};
      for (const side of sides){
        if(frameData[side])lastSeen[side]=frameData.now;
        else if(frameData.now-lastSeen[side]<110)continue;
        latest[side]=frameData[side];
        positions[side]=locateHand(latest[side],frame,positions[side]);
      }
      render();
    }
  };
}
