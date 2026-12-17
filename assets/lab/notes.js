import { escapeHTML as esc, templateById, chordText, tones } from "./library.js";
import { templates } from "./catalog.js";
import { select } from "./components.js";
import { icon } from "./icons.js?v=studio-ui1";

// Preserve the private note and attachment without presenting a disconnected inbox.
export function privateNotes({sheet,library,dialog,persist,notify}){
  const $=selector=>sheet.querySelector(selector);
  dialog("Private note",`<form id="compose">
    <p class="muted">Saved in this browser. Copy the note or share it with an app on your device.</p>
      <label for="note">Your note</label><textarea id="note" rows="5" maxlength="2000" placeholder="Want to play this together?">${esc(library.draft)}</textarea>
      <label for="attach">Add an original template</label>
      ${select("Add an original template","attach",[["","No attachment"],...templates.filter(t=>t.sourceKind==="original").map(t=>[t.id,t.title])],library.attachment)}
      <div id="attachment"></div><div class="actions"><button class="btn primary" type="submit">${icon("Copy",17)}Copy Message</button>
        ${navigator.share ? '<button class="btn" type="button" id="share-device">Share…</button>' : ""}
        <button type="button" class="link" id="clear-draft">Clear</button></div>
      <p id="feedback" role="status"></p></form>`);
  const note = $("#note"), attachment = $("#attach");
  function message() {
    const t = templateById(attachment.value);
    return [note.value.trim(), t && (t.title + " · " + tones[t.tone] + "\n" + chordText(t) + "\nGesture Music Lab")].filter(Boolean).join("\n\n");
  }
  function sync(write = true) {
    library.draft = note.value;
    library.attachment = attachment.value;
    $("#feedback").textContent = write && persist() ? "Draft saved on this device." : "";
    const t = templateById(attachment.value);
    $("#attachment").textContent = t ? chordText(t) : "";
    for (const button of $("#compose").querySelectorAll("button")) button.disabled = !message();
  }
  note.oninput = () => sync();
  attachment.onchange = () => sync();
  $("#clear-draft").onclick = ()=>{ if(!confirm("Clear this note and its attachment?"))return;note.value = attachment.value = ""; sync(); $("#feedback").textContent = "Draft cleared."; };
  $("#compose").onsubmit = async e=>{
    e.preventDefault();
    try { await navigator.clipboard.writeText(message()); $("#feedback").textContent = "Copied. Paste it into your messaging app."; }
    catch { dialog("Copy your message",`<textarea readonly rows="6">${esc(message())}</textarea>`); $("textarea").select(); }
  };
  if ($("#share-device")) $("#share-device").onclick = async ()=>{
    try { await navigator.share({text:message()}); }
    catch (e) { if (e.name!=="AbortError") notify("Sharing is unavailable. Try Copy Message."); }
  };
  sync(false);
}
