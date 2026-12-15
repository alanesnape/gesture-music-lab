// Produce a new static directory. Never publish, clean an existing directory,
// copy a local configuration file, or turn unreviewed music into a release.
import { execFileSync } from "node:child_process";
import { readFileSync, writeFileSync, mkdirSync, copyFileSync, lstatSync } from "node:fs";
import { resolve, join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { templates } from "../assets/lab/catalog.js";
import { publicSettings } from "../assets/lab/config.js";

const root = fileURLToPath(new URL("../", import.meta.url));
const [target, mode, ...extra] = process.argv.slice(2);
if (!target || !["--guest","--team-email"].includes(mode) || extra.length) {
  throw Error("Usage: node tools/build-pages.mjs NEW_DIRECTORY --guest|--team-email");
}
const dest = resolve(target);
const order = ["sunroom", "blue-hour", "night-drive", "after-rain", "sunday-coffee", "paper-moons", "tidal-glass", "electric-bloom"];
const approved = order.map(id => {
  const entries = templates.filter(t => t.id === id);
  if (entries.length !== 1 || entries[0].sourceKind !== "original" || entries[0].version !== 1 ||
      entries[0].materialId !== id) throw Error("Review required for " + id);
  return entries[0];
});
const result = JSON.parse(execFileSync(process.execPath, ["tools/validate-templates.mjs","--release","-"], {
  cwd:root,input:JSON.stringify(approved),encoding:"utf8"
}));
if (!result.ok || result.count!==order.length || result.review.length) throw Error("Catalog release checks failed");
const team = mode==="--team-email";
let settings={url:"",key:"",aiUrl:""};
if (team) {
  const {url,key}=JSON.parse(readFileSync(join(root,"assets/lab/config.local.json"),"utf8"));
  settings=publicSettings({url,key});
  if (!settings.url || !settings.key) throw Error("Use only a hosted URL and publishable key");
}
const runtime = [
  ".nojekyll","LICENSE","index.html","favicon.svg",
  ...["instrument","music","fullscreen","visuals"].map(s=>"assets/"+s+".js"),
  ...[1,2,3,4,5,6,7,"sequence"].map(s=>"assets/guide/"+s+".svg"),
  ...["account","app","arrange","auth","capture","cloud","ghost","icons","intent","library","preferences",
      "preview","profile","recording-stars","recording","stage","sync","take-store","takes","trim"].map(s=>"assets/lab/"+s+".js"),
  ...["auth","base","library","personal","recording","stage","takes"].map(s=>"assets/lab/"+s+".css"),
  "assets/lab/LUCIDE-LICENSE.txt","assets/lab/art/collection.webp","assets/lab/art/remember-me.webp"
];
mkdirSync(dest);
for (const name of runtime) {
  const source = join(root,name), file = join(dest,name.replace("remember-me.webp","acoustic.webp"));
  if (!lstatSync(source).isFile()) throw Error("Expected a regular file: " + name);
  mkdirSync(dirname(file),{recursive:true});
  if (name.endsWith("/library.css")) writeFileSync(file,readFileSync(source,"utf8").replaceAll("remember-me.webp","acoustic.webp"));
  else copyFileSync(source,file);
}
writeFileSync(join(dest,"assets/lab/catalog.js"),"export const templates = "+JSON.stringify(approved,null,2)+";\n");
writeFileSync(join(dest,"assets/lab/config.js"),"// Public browser configuration.\nexport const config = Object.freeze("+
  JSON.stringify({...settings,teamEmailOnly:team},null,2)+");\n");
copyFileSync(join(root,"tools/pages-readme.md"),join(dest,"README.md"));
console.log("Verified",result.count,"templates,",result.templates.reduce((n,t)=>n+t.steps,0),"steps.",mode);
