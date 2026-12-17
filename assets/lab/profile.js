import { cleanProfile, defaultProfile, speeds, styles, noteName, noteHz, detectPitch } from "./preferences.js";
import { tones, escapeHTML as esc } from "./library.js";
import { icon } from "./icons.js";
const notes = Array.from({length:52},(_,i)=>[i+33,noteName(i+33)]);
const gestures = [["original","As written"],["easy","Easier changes"],["fixed-right","Fixed pinch · thumb + index"]];
const registers = [[-1,"Low"],[0,"Original"],[1,"High"]];
const field = (name,label,entries,active)=>`<label class="rule"><span>${label}</span><span class="picker"><select id="mp-${name}">${entries.map(([v,label])=>`<option value="${esc(v)}" ${v===active?"selected":""}>${esc(label)}</option>`).join("")}</select>${icon("ChevronDown",16)}</span></label>`;
const options = (name,label,p)=>field(name,label,[["","Not set"],...notes],p[name]??"");
const curve = Array.from({length:76},(_,i)=>{
  const h=Math.round(6+88*(.5+.5*Math.cos((i-32)/13))*(.38+.62*Math.abs(Math.sin(.047*i**2))));
  return '<rect rx="2" x="'+(6*i)+'" y="'+(52-h/2)+'" height="'+h+'" width="3.4"/>';
}).join("");
function voiceView(p) {
  return `<section class="voice panel">
    <div class="panel-heading"><h2>Your voice</h2><button type="button" class="link" id="clear-range">Clear range</button></div>
    <p class="muted">Find two notes you can sing comfortably. You can also leave this blank.</p>
    <div class="pitch-display"><svg aria-hidden="true" viewBox="0 0 454 104">${curve}</svg>
      <div id="voice-display" aria-live="polite"></div><span id="voice-caption">Comfortable range</span>
    </div>
    <div class="voice-pair">${["low","high"].map((side,i)=>`<div>${options(side,i?"High note":"Low note",p)}
      <div class="actions"><button type="button" class="btn" data-listen="${side}">${icon("Mic2",17)}Sing ${side}</button>
      <button type="button" class="round" aria-label="Hear ${side} note" data-tone-note="${side}">${icon("Volume2",19)}</button></div></div>`).join("")}</div>
    <p class="muted" id="mp-status" role="status">Sing one steady note at a time. Microphone audio stays on this device and isn’t saved.</p>
  </section>`;
}
export function musicProfile(host,{profile,signal,save,remove,account,select,notify}) {
  const p=cleanProfile(profile) || defaultProfile();
  const $=s=>host.querySelector(s);
  host.innerHTML=`<div class="back"><a class="link" href="#studio">${icon("ChevronLeft",18)}My Studio</a></div>
    <header class="top"><h1>Music Profile</h1></header>
    <p class="local">${account?"Private to your account · Sync changes from My Studio.":"Private to this browser · No sign-in needed."}</p>
    <form id="mp-form">
      <div class="profile-panels">${voiceView(p)}
        <section class="panel play-prefs"><div class="panel-heading"><h2>How you play</h2></div>
          <p class="muted">Try these settings on a song before you apply them.</p>
          ${field("tone","Sound",[["","As written"],...Object.entries(tones)],p.tone)}
          ${field("style","Favorite style",[["","Any style"],...styles.map(s=>[s,s])],p.style)}
          ${field("gesture","Hand shapes",gestures,p.gesture)}
          ${field("rate","Practice speed",speeds.map(r=>[r,r+"×"]),p.rate)}
          ${field("octave","Accompaniment",registers,p.octave)}
        </section>
      </div>
      <div class="actions profile-actions"><button class="btn primary" id="save-profile">${icon("Check",18)}Save Preferences</button>
        <button class="btn" type="button" id="try-profile">Try on a song</button>
        ${profile?'<button type="button" class="link danger" id="delete-profile">Delete preferences</button>':""}
      </div>
      <p class="muted" id="mp-result" role="status"></p>
    </form>`;
  const get=k=>$("#mp-"+k);
  const value=key=>get(key).value===""?null:Number(get(key).value);
  const status=$("#mp-status"), display=$("#voice-display"), caption=$("#voice-caption");
  let context, track, timer, raf, ticket=0, listening="", beep;
  function update() {
    const l=value("low"), h=value("high");
    display.textContent = l===null && h===null ? "Find your range" : [l,h].map(n=>n===null?"…":noteName(n)).join(" – ");
    caption.textContent="Comfortable range";
    for(const k of ["low","high"]) {
      $("[data-tone-note="+k+"]").disabled = value(k)===null || Boolean(listening);
      const btn=$("[data-listen="+k+"]");
      btn.innerHTML=icon(listening===k?"Square":"Mic2",17)+(listening===k?"Stop":"Sing "+k);
      btn.setAttribute("aria-pressed",String(listening===k));
    }
    $("#clear-range").hidden=l===null && h===null && !listening;
  }
  function stop(msg) {
    ticket++; listening="";
    clearTimeout(timer); cancelAnimationFrame(raf);
    track?.getTracks().forEach(t=>t.stop()); track=null;
    if (beep) {try{beep.stop();}catch{} beep=null;}
    if (!signal.aborted) {update();if (msg) status.textContent=msg;}
  }
  signal.addEventListener("abort",()=>{stop();void context?.close().catch(()=>{});},{once:true});
  window.addEventListener("pagehide",()=>stop(),{signal});
  document.addEventListener("visibilitychange",()=>{if(document.hidden && listening) stop("Listening stopped.");},{signal});
  const audio=()=>context ||= new (window.AudioContext||window.webkitAudioContext)({sampleRate:48000});
  async function listen(k) {
    if(listening===k) return stop("Listening stopped. Your previous notes are unchanged.");
    stop();
    const job=ticket;
    listening=k;update();
    status.textContent="Allow microphone access, then sing a comfortable "+k+" note.";
    timer=setTimeout(()=>stop("Couldn’t find a steady note. Try a quiet room or choose one from the menu."),18000);
    try {
      const ctx=audio();
      await ctx.resume();
      if (job!==ticket) return;
      const mic=await navigator.mediaDevices.getUserMedia({audio:{autoGainControl:false,noiseSuppression:false,echoCancellation:false},video:false});
      if (job!==ticket) {mic.getTracks().forEach(t=>t.stop());return;}
      track=mic;
      const analyse=ctx.createAnalyser();analyse.fftSize=4096;
      ctx.createMediaStreamSource(mic).connect(analyse);
      const samples=new Float32Array(analyse.fftSize);
      let readAt=0,began=0, held=[];
      status.textContent="Hold a comfortable "+k+" note for a moment.";
      caption.textContent="Listening on this device";
      display.textContent="Sing now";
      function frame(now) {
        if (ticket!==job) return;
        if (now-readAt>65) {
          readAt=now;
          analyse.getFloatTimeDomainData(samples);
          const pitch=detectPitch(samples,ctx.sampleRate);
          if (pitch===null || (held.length && Math.abs(pitch-held[0])>.55)) held=[];
          if (pitch!==null) {
            if(!held.length) began=now;
            held.push(pitch);
            const note=Math.round(held.reduce((a,b)=>a+b,0)/held.length);
            display.textContent=noteName(note);
            if(now-began>550 && held.length>=6) {
              get(k).value=note;
              return stop("Heard "+noteName(note)+". Listen back or try again before saving.");
            }
          }
        }
        raf=requestAnimationFrame(frame);
      }
      raf=requestAnimationFrame(frame);
    } catch { if (ticket===job) stop("Microphone unavailable. Allow access or select a note by hand."); }
  }
  for (const k of ["low","high"]) {
    get(k).onchange=()=>stop("Use the speaker to check the selected note.");
    $("[data-listen="+k+"]").onclick=()=>listen(k);
    $("[data-tone-note="+k+"]").onclick=async()=>{
      stop();const request=ticket;
      try {
        const a=audio();await a.resume();
        if (request!==ticket) return;
        const n=value(k), at=a.currentTime, osc=a.createOscillator(), gain=a.createGain();
        osc.frequency.value=noteHz(n);osc.type="sine";
        gain.gain.setValueAtTime(0,at);gain.gain.linearRampToValueAtTime(.16,at+.04);
        gain.gain.exponentialRampToValueAtTime(.0001,at+1.2);
        osc.connect(gain).connect(a.destination);osc.start();osc.stop(at+1.25);beep=osc;
        status.textContent="Reference note · "+noteName(n);
      } catch { notify("Audio couldn’t start. Check this device’s sound settings."); }
    };
  }
  $("#clear-range").onclick=()=>{get("low").value=get("high").value="";stop("Save Preferences to keep this change.");};
  const data=()=>cleanProfile({low:value("low"),high:value("high"),tone:get("tone").value,
    style:get("style").value,gesture:get("gesture").value,rate:value("rate"),octave:value("octave")});
  function submit(tryIt) {
    stop();const next=data();
    if (!next) {
      status.textContent="Choose a low note and a higher note, or clear both.";
      get("low").focus();return;
    }
    if (tryIt) return select(next);
    save(next);
  }
  $("#mp-form").onsubmit=e=>{e.preventDefault();submit(false);};
  $("#try-profile").onclick=()=>submit(true);
  if($("#delete-profile")) $("#delete-profile").onclick=()=>{stop();remove();};
  update();
}
