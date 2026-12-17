import {icon} from "./icons.js?v=studio-ui1";
import {escapeHTML as esc} from "./library.js";

const tabs={
  explore:[["","For You","Sparkles"],["performances","Performances","Mic2"],["templates","Templates","LayoutGrid"]],
  create:[["","Generate","Generate"],["free","Free Play","Hand"],["composer","Composer","Piano"]],
  studio:[["","Projects","Folder"],["recordings","Recordings","AudioLines"],["published","Published","Radio"],["saved","Saved","Bookmark"]]
};
export function subnav(page,active="",title="",extra=""){
  return `<div class="section-nav">${title?`<h1>${esc(title)}</h1>`:""}
    <div class="subtabs" role="navigation" aria-label="${esc(title||page)} sections">
    ${tabs[page].map(([id,label,symbol])=>`<a href="#${page}${id?"/"+id:""}" ${active===id?'aria-current="page"':""}>${icon(symbol,18)}${label}</a>`).join("")}</div>${extra}</div>`;
}
export function art(song,size=""){
  return `<span aria-hidden="true" class="cover album ${esc(song.id)} ${size}">${song.id==="custom"?icon("Music2",32):""}</span>`;
}
export function empty(title,detail,action=""){
  return `<div class="quiet-state"><h2>${esc(title)}</h2><p>${esc(detail)}</p>${action}</div>`;
}
export function select(label,id,entries,current){
  return `<div class="picker"><select aria-label="${esc(label)}" id="${id}">${entries.map(([v,name])=>`<option value="${esc(v)}" ${String(v)===String(current)?"selected":""}>${esc(name)}</option>`).join("")}</select>${icon("ChevronDown",16)}</div>`;
}
