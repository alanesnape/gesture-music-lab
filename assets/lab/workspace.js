import { createProjects, makeProject } from "./projects.js";
import { customTemplate, arrange } from "./arrange.js";
import { templateById, restoreSong, initial, tones } from "./library.js";

// A navigation snapshot also lets Back restore an unsaved generated score.
// Only projects the user edits are persisted beyond the tab.
export function workspace({storageKey,customKey,notify,go,library,persist}){
  const projects=createProjects({key:storageKey,notify});
  const snapshots=new Map();
  const template=song=>makeProject(song,initial(song),{uid:song.id});
  const legacy=v=>projects.get(v.uid)||makeProject(restoreSong(v),v.settings,{...v,kind:"version"});
  const sessionKey=id=>storageKey+".active."+id;
  function open(page,p){
    snapshots.set(p.uid,structuredClone(p));
    if(snapshots.size>24)snapshots.delete(snapshots.keys().next().value);
    try{sessionStorage.setItem(sessionKey(p.uid),JSON.stringify(p));}catch{}
    go(page+"/"+p.uid);
  }
  function forget(uid){
    snapshots.delete(uid);
    try{sessionStorage.removeItem(sessionKey(uid));}catch{}
  }
  function restore(id){
    const source=templateById(id);
    if(source)return template(source);
    if(id==="custom")return makeProject(customTemplate(sessionStorage.getItem(customKey)));
    const active=projects.get(id)||snapshots.get(id)||JSON.parse(sessionStorage.getItem(sessionKey(id))||"null");
    if(!active||!Object.hasOwn(tones,active.settings.tone))throw Error("Unavailable");
    arrange(active.song,active.settings);
    return structuredClone(active);
  }
  function remix(p){
    const copy=makeProject(p.song,p.settings,{name:p.name.slice(0,92)+" Remix",kind:"remix",
      parentId:p.uid,rootId:p.rootId||p.uid,guide:p.guide,theme:p.theme});
    projects.put(copy);
    open("edit",copy);
  }
  function favorites(){
    try{return JSON.parse(localStorage.getItem(storageKey+".favorites")||"[]");}catch{return [];}
  }
  const saved=p=>templateById(p.uid)?library().bookmarks.includes(p.uid):favorites().some(f=>f.uid===p.uid);
  function save(p,button){
    const was=saved(p);
    if(templateById(p.uid)){
      const lib=library();
      lib.bookmarks=was?lib.bookmarks.filter(id=>id!==p.uid):[p.uid,...lib.bookmarks];
      if(!persist())return;
    }else{
      try{
        const items=favorites().filter(f=>f.uid!==p.uid);
        if(!was)items.unshift(p);
        localStorage.setItem(storageKey+".favorites",JSON.stringify(items));
      }catch{return notify("Couldn’t update your saved arrangements.");}
    }
    for(const b of new Set([button,...document.querySelectorAll('[data-favorite="'+CSS.escape(p.uid)+'"]')])){
      if(!b)continue;
      b.setAttribute("aria-pressed",String(!was));
      const label=b.querySelector("[data-save-label]");
      if(label)label.textContent=was?"Save":"Saved";
    }
    notify(was?"Removed from Saved.":"Saved to My Studio.");
  }
  return {projects,template,legacy,restore,forget,remix,save,saved,favorites,
    play:p=>open("perform",p),edit:p=>open("edit",p)};
}
