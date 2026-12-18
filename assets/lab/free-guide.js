import { cueImage, cues } from "./cues.js";
import { icon } from "./icons.js?v=studio-ui1";

// Keep the two poses outside the video and its coordinate system. Changing
// chords never moves the camera or changes which part of it is tracked.
export function freeGuide(station, signal) {
  const $=id=>station.querySelector("#"+id);
  station.classList.add("camera-play");
  $("stage").dataset.mode="camera";
  $("stage-settings").querySelector('[data-mode="starfield"]').closest(".stage-setting").hidden=true;
  const room=document.createElement("div");
  room.className="free-workspace";
  $("stage").before(room);
  room.append($("stage"));
  const slot=(id,title)=>`<section id="free-${id}" class="free-pose">
    <div class="pose-name"><span>${title}</span><strong></strong></div>
    <div class="pose-hands">
      <figure><img alt=""><figcaption></figcaption></figure>
      <figure><img alt=""><figcaption></figcaption></figure>
    </div>
  </section>`;
  room.insertAdjacentHTML("beforeend",`<aside id="free-guide" aria-label="Ghost Gesture" hidden>
    ${slot("now","Now")}${slot("next","Next")}
    <div id="free-done" hidden><strong>All chords played</strong>
      <button type="button">${icon("RotateCcw",18)}Play again</button>
    </div>
  </aside>`);
  $("free-done").querySelector("button").addEventListener("click",()=>$("gsRestart").click(),{signal});
  $("stage").insertAdjacentHTML("beforeend",`
    <div class="camera-frame" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
    <div class="free-camera">
      <span class="camera-hint">Or tap the pads below to play without a camera.</span>
      <span class="record-hint">Record starts the camera too. Guides stay out of your video.</span>
    </div>`);
  station.querySelector(".free-camera").prepend($("cameraToggle"));
  $("free-guide").setAttribute("aria-live","polite");
  $("free-guide").setAttribute("aria-atomic","true");

  function showPose(id,step,repeat) {
    const node=$(id);
    node.hidden=!step;
    if(!step)return;
    const name=node.querySelector("strong");
    name.textContent=step.chord;
    name.dataset.length=step.chord.length>4?"long":step.chord.length>2?"medium":"short";
    const hint=cues(step);
    const left=hint.left.replace("Hold over ","").replace(/^./,c=>c.toUpperCase());
    const right=repeat?"Pinch again":"Pinch";
    node.querySelectorAll("figure").forEach((hand,i)=>{
      const img=hand.querySelector("img");
      const uri=cueImage(step,i?"right":"left");
      if(img.getAttribute("src")!==uri)img.src=uri;
      img.alt=i?"Right hand, "+(repeat?"release, then ":"")+hint.right.toLowerCase():"Left palm, "+hint.left.toLowerCase();
      hand.querySelector("figcaption").textContent=i?right:left;
    });
  }

  return (steps,at,visible)=>{
    $("free-guide").hidden=!visible;
    if(!visible)return;
    const step=steps[at],next=steps[at+1];
    showPose("free-now",step,at>0 && steps[at-1]?.slot===step?.slot);
    showPose("free-next",next,step?.slot===next?.slot);
    $("free-done").hidden=!!step;
    $("free-now").querySelector(".pose-name span").textContent=next?"Now":"Last chord";
  };
}
