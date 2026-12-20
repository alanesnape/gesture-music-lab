import { arrange, customTemplate } from "./arrange.js";
import { makeProject } from "./projects.js";
import { icon } from "./icons.js?v=studio-ui1";

// This is a transient score, scoped to the current performance. Do not
// overwrite an open composition or save partial input to the user's library.
export function mountFreeChords({station,signal,guide,replaceScore},sketch,onChange,freestyle=false) {
  const form=document.createElement("form");
  form.className="free-chords";
  form.setAttribute("aria-label","Ghost Gesture");
  form.innerHTML=`
    <label for="free-chords">Chords</label>
    <div class="chord-entry">
      <input type="text" id="free-chords" aria-label="Chords for Ghost Gesture" aria-describedby="chord-error"
        placeholder="C Am F G" enterkeyhint="go" spellcheck="false"
        autocapitalize="off" autocomplete="off" autocorrect="off" maxlength="4096">
      <button type="button" id="clear-chords" aria-label="Clear chords and return to Free Play" hidden>${icon("X",16)}</button>
    </div>
    <button type="submit" id="guide-chords">${icon("Hand",18)}<span>Guide me</span></button>
    <div id="chord-error" role="alert" hidden></div>`;
  station.querySelector(".play-options").append(form);
  const input=form.querySelector("input"),clear=form.querySelector("#clear-chords");
  const submit=form.querySelector("#guide-chords"),error=form.querySelector("#chord-error");
  const example="C Am F G";
  let active="", timer, composing=false;
  function hint(message="") {
    error.hidden=!message;
    error.textContent=message;
    input.setAttribute("aria-invalid",String(!!message));
    clear.hidden=!input.value && !active;
    const text=input.value.trim();
    const show=active && text===active && guide.mode==="self";
    submit.querySelector("span").textContent=show?"Hide guide":text?"Guide me":"Try guide";
    submit.title=show?"Hide Ghost Gesture":text?"Show Ghost Gesture":"Try "+example;
    form.dataset.guided=String(!!show);
  }
  function apply() {
    clearTimeout(timer);
    if(signal.aborted || input.disabled || composing)return;
    const text=input.value.trim();
    if(text===active) {
      hint();
      return;
    }
    let next=null,score=null;
    if(text) {
      try {
        const song=customTemplate(text.replace(/\s*[-–—]+\s*(?=[A-Ga-g])/g," "));
        song.tone=station.querySelector("#toneSelect").value;
        if(sketch) {
          song.bpm=sketch.bpm;
          try { arrange({...song,mappingKey:sketch.key}); song.mappingKey=sketch.key; } catch {}
        }
        next=makeProject(song);
        score=arrange(song,next.settings);
      } catch(err) {
        hint(err.message);
        return;
      }
    }
    if(!replaceScore(score))return;
    active=text;
    onChange(next);
    hint();
  }
  function schedule() {
    clearTimeout(timer);
    hint();
    if(!composing)timer=setTimeout(apply,400);
  }
  input.addEventListener("compositionstart",()=>{composing=true;clearTimeout(timer);},{signal});
  input.addEventListener("compositionend",()=>{composing=false;schedule();},{signal});
  input.addEventListener("input",schedule,{signal});
  input.addEventListener("paste",event=>{
    // Single-line controls otherwise collapse adjacent rows into one chord.
    const text=event.clipboardData?.getData("text/plain");
    if(!text || !/[\r\n]/.test(text))return;
    event.preventDefault();
    const phrase=text.trim().replace(/[\r\n]+/g,"|");
    if(input.value.length+phrase.length-(input.selectionEnd-input.selectionStart)>input.maxLength) {
      hint("Try a shorter progression.");
      return;
    }
    input.setRangeText(phrase,input.selectionStart,input.selectionEnd,"end");
    schedule();
  },{signal});
  // Enter always confirms typed chords. Only an explicit click on the
  // hide action should turn off hints. Blur must not race the Record button.
  let hideOnClick=null;
  submit.addEventListener("pointerdown",()=>{hideOnClick=form.dataset.guided==="true";},{signal});
  submit.addEventListener("pointercancel",()=>{hideOnClick=null;},{signal});
  input.addEventListener("keydown",event=>{
    if(event.key==="Enter" && !event.isComposing)hideOnClick=false;
  },{signal});
  form.addEventListener("submit",event=>{
    event.preventDefault();
    const same=!!active && input.value.trim()===active;
    const hide=same && guide.mode==="self" && (hideOnClick ?? true);
    hideOnClick=null;
    if(!input.value.trim())input.value=example;
    apply();
    if(!error.hidden){input.focus();return;}
    if(same)guide.setMode(hide?"free":"self");
    hint();
    input.blur();
  },{signal});
  clear.addEventListener("click",()=>{input.value="";apply();},{signal});
  station.addEventListener("recordingchange",()=>{
    const locked=["starting","recording","finishing"].includes(station.querySelector("#capture-slot").dataset.state);
    if(locked)clearTimeout(timer);
    input.disabled=clear.disabled=submit.disabled=locked;
  },{signal});
  signal.addEventListener("abort",()=>clearTimeout(timer),{once:true});
  input.value=sketch?.text.replace(/[\r\n]+/g,"|")||"";
  apply();
  if(freestyle && active){guide.setMode("free");hint();}
  return ()=>{
    if(composing)return false;
    apply();
    if(!error.hidden)input.focus();
    return error.hidden && active===input.value.trim();
  };
}
