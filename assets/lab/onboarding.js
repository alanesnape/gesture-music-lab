// A contextual hint only. Every pad and camera works without completing it.
export function stageCoach(station, {signal, storageKey, guide, first}) {
  const find = id => station.querySelector("#" + id);
  const stage = find("stage"), box = find("stageCoach");
  const key = storageKey + ".stage-coach.v1";
  let finished = false, hands = false, confirmed = false;
  try { finished = localStorage.getItem(key) === "done"; } catch {}

  function refresh() {
    const {camera, audio} = stage.dataset;
    if (guide.running || guide.mode !== "guided") confirmed = false;
    const live = camera === "live";
    const busy = station.dataset.recording === "true" || guide.running ||
      (guide.mode === "guided" && guide.snapshot()?.phase !== "ready");
    box.hidden = !first || guide.mode === "free" || busy || camera === "error" ||
      camera === "requesting" || (finished && !confirmed);
    if (box.hidden) return;
    const text = confirmed ? first+" played. Start the rhythm when you’re ready." :
      !live ? "Tap "+first+" below to try it. No camera needed." :
      audio !== "running" ? "Turn on sound to play." :
      hands ? "Pinch your right thumb and index finger to play "+first+"." :
      "Show both hands to the camera.";
    if (box.textContent !== text) box.textContent = text;
  }

  function success() {
    if (finished || !first || guide.mode === "free") return;
    finished = true;
    confirmed = guide.mode === "guided" && guide.snapshot()?.phase === "ready";
    try { localStorage.setItem(key, "done"); } catch {}
    refresh();
  }

  find("coachAgain").addEventListener("click", () => {
    finished = confirmed = false;
    try { localStorage.removeItem(key); } catch {}
    find("stage-settings").close();
    guide.reset();
    refresh();
  }, {signal});
  document.addEventListener("gesturelab:session", () => {
    if (stage.dataset.camera !== "live") hands = false;
    refresh();
  }, {signal});
  document.addEventListener("gesturelab:hands", ({detail}) => {
    const visible = !!(detail.left && detail.right);
    if (visible !== hands) { hands = visible; refresh(); }
  }, {signal});
  station.addEventListener("recordingchange", refresh, {signal});
  refresh();
  return {refresh, success};
}
