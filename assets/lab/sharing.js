import {encodeArrangement,decodeArrangement} from "./share-codec.js";
import {escapeHTML as esc,tones} from "./library.js";
import {art,empty} from "./components.js";
import {arrange} from "./arrange.js";
import {icon} from "./icons.js?v=studio-ui1";

const fragment="#share/";
const offline=location.protocol==="file:";
const local=offline||["localhost","127.0.0.1","[::1]"].includes(location.hostname);
const base=offline?"":location.origin+location.pathname;

export function openShare(ctx,p){
  const {sheet,dialog}=ctx;
  let link;
  try{link=base+fragment+encodeArrangement(p);}
  catch{
    dialog("Can’t share this arrangement",'<p>Check the chords and tempo, or try a shorter section. Your project is unchanged.</p>');
    return;
  }
  const native=!offline&&navigator.share&&(!navigator.canShare||navigator.canShare({url:link}));
  const info=offline?"Copy the code and use Open shared arrangement in the profile menu of another copy of this preview.":
    local?"This link opens on this computer while the preview server is running. On another device, paste it into the same build using Open shared arrangement.":"Anyone with the link can play or remix this arrangement.";
  dialog("Share arrangement",`<div class="share-sheet">
    <div class="shared-song">${art(p.song,"thumb")}<div><h3>${esc(p.name)}</h3><p>${esc(tones[p.settings.tone])} · ${Math.round(p.song.bpm*p.settings.rate)} BPM</p></div></div>
    <p>Shares the music and playing settings. Your private title, notes, recordings and account details stay out of the link.</p>
    <label for="arrangement-link">${offline?"Arrangement code":"Arrangement link"}</label>
    <input id="arrangement-link" readonly spellcheck="false" value="${esc(link)}">
    <p class="muted">${info}</p>
    <div class="actions">
      <button class="btn primary" id="copy-link">${icon("Copy",17)}${offline?"Copy Code":"Copy Link"}</button>
      ${native?`<button class="btn" id="native-share">${icon("Share2",17)}Share</button>`:""}
    </div><small role="status"></small>
  </div>`);
  const input=sheet.querySelector("#arrangement-link"),message=sheet.querySelector('[role="status"]');
  input.onclick=()=>input.select();
  sheet.querySelector("#copy-link").onclick=async()=>{
    try{
      await navigator.clipboard.writeText(link);
      message.textContent=offline?"Code copied.":"Link copied.";
    }catch{
      input.focus();input.select();
      message.textContent="Use Copy on the selected text.";
    }
  };
  if(native)sheet.querySelector("#native-share").onclick=async()=>{
    try{await navigator.share({title:"GestureLab arrangement",url:link});}
    catch(err){if(err.name!=="AbortError")message.textContent="Couldn’t open sharing. Try Copy Link.";}
  };
}

export function importShared(ctx){
  ctx.dialog("Open shared arrangement",`<form id="import-song" class="share-sheet">
    <label for="share-code">Paste a GestureLab link or code</label>
    <textarea id="share-code" rows="3" required maxlength="8192" spellcheck="false"></textarea>
    <p role="alert" class="error"></p>
    <button class="btn primary">Open Arrangement</button></form>`);
  const form=ctx.sheet.querySelector("#import-song");
  form.onsubmit=e=>{
    e.preventDefault();
    const value=form.querySelector("textarea").value.trim();
    try{
      const index=value.indexOf(fragment);
      if(index<0)throw Error();
      const data=value.slice(index+fragment.length);
      decodeArrangement(data);
      ctx.sheet.close();
      ctx.go("share/"+data);
    }catch{form.querySelector('[role="alert"]').textContent="Check that the complete arrangement link or code was copied.";}
  };
}
export function mountShared(ctx,payload){
  const {main,signal}=ctx;
  let p;
  document.title="Shared arrangement · GestureLab";
  try{p=decodeArrangement(payload);}
  catch{
    main.innerHTML=empty("This link can’t be opened","The arrangement is incomplete or uses an unsupported format.",'<a class="btn primary" href="#explore">Explore Music</a>');
    return;
  }
  const score=arrange(p.song,p.settings);
  const labels={guided:"Guided",assisted:"Assisted",free:"Freestyle"};
  main.innerHTML=`<article class="shared-arrangement">
    ${art(p.song)}
    <div><p class="overline">Shared arrangement</p>
      <h1>${esc(p.name)}</h1>
      <p>${esc(tones[p.settings.tone])} · ${esc(score.mappingKey)} · ${Math.round(score.bpm*p.settings.rate)} BPM</p>
      <p>${esc(p.song.difficulty)} · ${labels[p.guide]} · ${p.theme==="camera"?"Live camera":"Starfield"}</p>
      <div class="shared-chords">${score.steps.map(s=>`<b>${esc(s.chord)}</b>`).join("")}</div>
      <div class="actions">
        <button class="btn primary" id="play-shared">${icon("Hand",17)}Play This</button>
        <button class="btn" id="preview-shared">Preview</button>
        <button class="btn" id="remix-shared">Remix</button>
        <button class="round" id="share-again" aria-label="Share arrangement">${icon("Share2",18)}</button>
      </div>
      <small>${esc(p.song.source)}</small>
    </div></article>`;
  const button=main.querySelector("#preview-shared");
  button.onclick=()=>ctx.preview(p);
  main.querySelector("#play-shared").onclick=()=>ctx.play(p);
  main.querySelector("#remix-shared").onclick=()=>ctx.remix(p);
  main.querySelector("#share-again").onclick=()=>openShare(ctx,p);
  document.addEventListener("gml-preview",()=>{
    button.textContent=ctx.mini.project?.uid===p.uid&&!ctx.mini.paused?"Pause":"Preview";
  },{signal});
}
