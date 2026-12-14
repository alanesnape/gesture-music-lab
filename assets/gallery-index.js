// A modal view of the current page. Navigation never creates a new instrument.
import { exitPerformance } from "./fullscreen.js?v=gallery-1";

const index = document.getElementById("galleryIndex");
const triggers = [document.getElementById("indexToggle"), document.getElementById("stageIndexToggle")];
const closeButton = document.getElementById("indexClose");
const station = document.getElementById("instrument");
const lesson = document.getElementById("lesson");
const links = Array.from(index.querySelectorAll("nav a"));
const source = index.querySelector(".index-source");
const focusOrder = [closeButton, ...links, source];
const darkChrome = document.querySelector('meta[name="theme-color"][media*="dark"]');
const lightChrome = document.querySelector('meta[name="theme-color"][media*="light"]');
const originalDarkColor = darkChrome.content;
const masthead = document.querySelector(".masthead");
let opener = null;
let instrumentDestination = null;

function currentChapter() {
  const readingLine = Math.min(innerHeight * .24, Math.max(masthead.offsetHeight + 24, 100));
  if (!station.classList.contains("is-performing")) {
    if (document.getElementById("credits").getBoundingClientRect().top <= readingLine) return "#contributions";
    if (document.getElementById("troubleshooting").getBoundingClientRect().top <= readingLine) return "#lesson";
    if (document.getElementById("contributions").getBoundingClientRect().top <= readingLine) return "#contributions";
    if (document.getElementById("technology").getBoundingClientRect().top <= readingLine) return "#technology";
    if (station.getBoundingClientRect().top > readingLine) return "#top";
  }
  if (station.classList.contains("is-performing")) return "#instrument";
  if (!lesson.hidden && instrumentDestination !== "#instrument") return "#lesson";
  return "#instrument";
}

function openIndex(button) {
  if (index.open) return;
  opener = button;
  const chapter = currentChapter();
  for (const link of links) {
    if (link.hash === chapter) link.setAttribute("aria-current", "location");
    else link.removeAttribute("aria-current");
  }
  index.showModal();
  darkChrome.content = lightChrome.content;
  for (const trigger of triggers) trigger.setAttribute("aria-expanded", "true");
  index.scrollTop = 0;
  closeButton.focus({ preventScroll: true });
}
function dismiss(restoreFocus = true) {
  if (!index.open) return;
  index.close();
  darkChrome.content = originalDarkColor;
  for (const trigger of triggers) trigger.setAttribute("aria-expanded", "false");
  if (restoreFocus && opener?.isConnected) opener.focus({ preventScroll: true });
}
for (const trigger of triggers) trigger.addEventListener("click", () => openIndex(trigger));
closeButton.addEventListener("click", () => dismiss());
index.addEventListener("cancel", event => {
  event.preventDefault();
  dismiss();
});
index.addEventListener("keydown", event => {
  if (event.key === "Escape") {
    // The same key can also exit the fullscreen performer underneath.
    event.preventDefault();
    event.stopPropagation();
    dismiss();
  } else if (event.key === "Tab" && !event.altKey && !event.ctrlKey && !event.metaKey) {
    // Include links even when the browser's default Tab order skips anchors.
    const position = focusOrder.indexOf(document.activeElement);
    const next = (position + (event.shiftKey ? -1 : 1) + focusOrder.length) % focusOrder.length;
    event.preventDefault();
    focusOrder[next].focus();
  }
});
index.addEventListener("click", event => {
  if (event.target !== index) return;
  const box = index.getBoundingClientRect();
  if (event.clientX < box.left || event.clientX >= box.right || event.clientY < box.top || event.clientY >= box.bottom) dismiss();
});

async function visit(hash) {
  dismiss(false);
  if (station.classList.contains("is-performing")) {
    if (hash === "#instrument") { triggers[1].focus({ preventScroll: true }); return; }
    await exitPerformance();
    // Fullscreen restores its entry scroll on the next frame. Navigate afterwards.
    await new Promise(requestAnimationFrame);
  }
  if (location.hash !== hash) history.pushState({ galleryChapter: hash }, "", hash);
  instrumentDestination = hash;
  if (hash === "#lesson") {
    document.getElementById("tourStart").click();
    return;
  }
  const target = document.querySelector(hash);
  const focusTarget = hash === "#top" ? document.getElementById("title") : target.querySelector(":scope > h2") || target;
  focusTarget.focus({ preventScroll: true });
  if (hash === "#top") window.scrollTo({ top: 0, behavior: "instant" });
  else target.scrollIntoView({ block: "start", behavior: "instant" });
}

for (const link of links) link.addEventListener("click", event => {
  if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
  event.preventDefault();
  void visit(link.hash);
});
for (const button of document.querySelectorAll("#heroPlay, #tourStart, [data-lesson-entry]")) {
  button.addEventListener("click", () => { instrumentDestination = "#lesson"; });
}

// The browser restores the history entry's scroll. Move the reading position
// to the same chapter without restarting the guide or moving a media control.
window.addEventListener("popstate", event => {
  if (index.open) dismiss(false);
  const hash = event.state?.galleryChapter || location.hash || "#top";
  instrumentDestination = hash;
  if (hash === "#lesson" || hash === "#guide") return;
  const target = links.some(link => link.hash === hash) ? document.querySelector(hash) : null;
  if (target) {
    const heading = hash === "#top" ? document.getElementById("title") : target.querySelector(":scope > h2") || target;
    heading.focus({ preventScroll: true });
  }
});
