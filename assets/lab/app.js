import { mountStage } from "./stage.js";
import { icon } from "./icons.js";

document.querySelector("nav").innerHTML = '<a href="./" aria-current="page">' + icon("AudioLines") + "Free Play</a>";
const main = document.querySelector("main");
main.innerHTML = '<header class="top"><h1>Free Play</h1></header><div id="player"></div>';
const dispose = mountStage(document.querySelector("#player"), null, {tone:"warmSynth", key:"C"});
window.addEventListener("pagehide", dispose, {once:true});
