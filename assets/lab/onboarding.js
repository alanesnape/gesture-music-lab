// An in-stage coach, never a permission gate. Step changes depend on the
// audio context, detector frames and notes the instrument really sounded.
export function stageCoach(station, {signal, storageKey, guide, first}) {
  const $ = id=>station.querySelector("#"+id);
  const stage = $("stage"), box = $("stageCoach"), label = $("coachMessage"), action = $("coachNext");
  const key = storageKey+".stage-coach.v1";
  let finished = false, hands = false, touch = false, played = false;
  try { finished = localStorage.getItem(key)==="done"; } catch {}
  function save() {
    finished=true;
    try { localStorage.setItem(key,"done"); } catch {}
    refresh();
  }
  function refresh() {
    const {camera,audio} = stage.dataset;
    box.hidden = finished || !first || guide.mode==="free" || guide.running || station.dataset.recording==="true";
    if (box.hidden) return;
    const live = camera==="live";
    if (camera==="error") touch=true;
    const cue = played ? ["First chord played!", "Continue","continue"] :
      audio!=="running" ? ["1 · Start with sound", "Enable sound","sound"] :
      !live && !touch ? ["2 · Show both hands or use the pads", "Use pads","pads"] :
      live && !hands ? ["2 · Show both hands to the camera", "Use pads","pads"] :
      live ? ["3 · Select the tile with your left palm, then pinch with your right hand to play "+first, "", ""] :
      ["3 · Tap the highlighted "+first+" pad", "Find pad","target"];
    if (action.dataset.step!==cue[2] || label.textContent!==cue[0]) {
      label.textContent=cue[0];
      action.textContent=cue[1];
      action.dataset.step=cue[2];
      action.hidden=!cue[1];
    }
  }
  function success() {
    if (finished || played || !first || guide.mode==="free") return;
    played=true;
    // Persist the achievement immediately, including when the user is
    // already performing or leaves via Back instead of pressing Continue.
    try { localStorage.setItem(key,"done"); } catch {}
    if (guide.running) save();
    else refresh();
  }
  action.addEventListener("click",()=>{
    switch (action.dataset.step) {
      case "sound": $("audioToggle").click(); break;
      case "pads":
        touch=true;
        if (["live","requesting"].includes(stage.dataset.camera)) $("cameraToggle").click();
        refresh();
        break;
      case "target": $("gsPads").querySelector("[aria-current]")?.focus(); break;
      case "continue":
        save();
        if (guide.mode==="guided" && !guide.running) guide.start();
        break;
    }
  },{signal});
  $("coachSkip").addEventListener("click",save,{signal});
  $("coachAgain").addEventListener("click",()=>{
    finished=hands=played=touch=false;
    try { localStorage.removeItem(key); } catch {}
    $("stage-settings").close();
    guide.reset();
    refresh();
  },{signal});
  document.addEventListener("gesturelab:session",()=>{
    if (stage.dataset.camera!=="live") hands=false;
    refresh();
  },{signal});
  document.addEventListener("gesturelab:hands",({detail})=>{
    const visible = !!(detail.left && detail.right);
    if (visible!==hands) { hands=visible; refresh(); }
  },{signal});
  station.addEventListener("recordingchange",refresh,{signal});
  refresh();
  return {refresh,success};
}
