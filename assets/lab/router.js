export const sections = [
  ["explore","Compass","Explore"], ["create","CirclePlus","Create"], ["studio","LibraryBig","My Studio"]
];
const routes = {
  explore:["","performances","templates"], create:["","composer","free"],
  studio:["","recordings","published","saved"], profile:[""],cloud:[""],
  edit:null, perform:null, take:null, share:null
};
export function resolve(hash) {
  let [page,id="",...extra]=hash.slice(1).split("/");
  if(page==="rhythm"){page="perform";id||="blue-hour";}
  if(page==="messages") {page="studio";id="";}
  if(page==="free"){page="create";id="free";}
  if(!Object.hasOwn(routes,page)||extra.length) return resolve("#explore");
  if(routes[page]&&!routes[page].includes(id)) id="";
  if(!routes[page] && page!=="share" && !/^[a-z0-9-]{1,90}$/i.test(id))return resolve("#explore");
  const path=page+(id?"/"+id:"");
  return {page:path==="create/free"?"free":page,id,path};
}

// Hash entries made by this tab carry a return target. Direct links never
// send the visitor out of the application when the workspace closes.
export function createRouter() {
  if("scrollRestoration" in history)history.scrollRestoration="manual";
  let previous="", entry;
  const positions=new Map();
  return {
    read(){
      const next=resolve(location.hash);
      if(entry) positions.set(entry,scrollY);
      if(positions.size>150)positions.delete(positions.keys().next().value);
      const state=history.state || {};
      const known=state.path===next.path && state.entry;
      entry=known||crypto.randomUUID();
      history.replaceState({...state,entry,path:next.path,from:known?state.from:previous},"","#"+next.path);
      previous=next.path;
      next.y=positions.get(entry)||0;
      return next;
    },
    back(fallback="explore"){
      if(history.state?.from)history.back();
      else location.hash=fallback;
    }
  };
}
