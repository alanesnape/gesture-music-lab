// Position and velocity are retained on every retarget. The exact solution of a
// damped spring is stable even when a frame is late.
const reduced=matchMedia("(prefers-reduced-motion: reduce)");
function spring(value,paint,settled=()=>{}) {
  let target=value,velocity=0,frame=0,time,omega,damping;
  function stop(){cancelAnimationFrame(frame);frame=0;}
  function set(next){stop();target=value=next;velocity=0;paint(value);}
  function tick(now) {
    const dt=Math.max(0,(now-time)/1000);
    time=now;
    const offset=value-target, c=damping*omega;
    const b=velocity+c*offset,fall=Math.exp(-c*dt);
    const w=omega*Math.sqrt(1-damping*damping);
    const sine=w?Math.sin(w*dt)/w:dt,cos=Math.cos(w*dt);
    const x=fall*(offset*cos+b*sine);
    value=target+x;
    velocity=fall*(b*cos-offset*w*w*sine)-c*x;
    if(reduced.matches || (Math.abs(x)<.00035 && Math.abs(velocity)<.008)){
      set(target);settled(value);return;
    }
    frame=requestAnimationFrame(tick);
    paint(value);
  }
  function to(next,speed=velocity,response=.36,ratio=1){
    stop();target=next;velocity=speed;omega=2*Math.PI/response;damping=ratio;
    if (reduced.matches) {set(target);settled(target);return;}
    time=performance.now();frame=requestAnimationFrame(tick);
  }
  return {to,set,stop,get x(){return value},get velocity(){return velocity},get target(){return target}};
}

// A tap remains a tap until direction is known. Native vertical scrolling wins
// if the pointer turns downwards over a record sleeve.
function track(node,axis,begin,move,release,signal) {
  let id,first,grabbed=false,samples=[],suppress=false;
  const pos=e=>axis==="x"?e.clientX:e.clientY;
  const cross=e=>axis==="x"?e.clientY:e.clientX;
  function add(e){
    samples.push([pos(e),e.timeStamp]);
    while(samples.length>1 && e.timeStamp-samples[0][1]>92) samples.shift();
  }
  function end(e) {
    if(id!==e.pointerId) return;
    // A fast flick may finish before the next coalesced pointermove.
    if(e.type==="pointerup") update(e);
    id=null;
    if(!grabbed) return;
    grabbed=false;
    const dt=e.timeStamp-samples[0][1];
    const v=dt>0?(pos(e)-samples[0][0])*1000/dt:0;
    release(v,e.type!=="pointerup");
    suppress=true;
  }
  const opts={signal};
  node.addEventListener("pointerdown",e=>{
    if(!e.isPrimary || e.button!==0 || id!=null) return;
    suppress=false;
    if(e.target.closest("button,a,input,textarea,select")) return;
    first=e;id=e.pointerId;samples=[];add(e);
    node.setPointerCapture(id);
    if(axis==="y")e.preventDefault();
  },opts);
  function update(e){
    if(e.pointerId!==id) return;
    const delta=pos(e)-pos(first);
    if(!grabbed){
      const perp=Math.abs(cross(e)-cross(first));
      if(perp>7 && perp>Math.abs(delta)){id=null;return;}
      if(Math.abs(delta)<7)return;
      grabbed=true;begin();
    }
    add(e);move(delta);
  }
  node.addEventListener("pointermove",update,opts);
  for(const type of ["pointerup","pointercancel","lostpointercapture"]) node.addEventListener(type,end,opts);
  node.addEventListener("click",e=>{
    if(!suppress || !e.detail)return;
    suppress=false;e.preventDefault();e.stopImmediatePropagation();
  },{signal,capture:true});
}

export function carousel(root,start,change,signal) {
  const deck=root.querySelector(".decks"), rail=root.querySelector(".rail");
  const slides=Array.from(rail.children), dots=Array.from(root.querySelectorAll("[data-dot]"));
  const count=slides.length,wrap=x=>(x%count+count)%count;
  let base,baseDrag=0,stride,selected=-1;
  function paint(x) {
    for(const [i,slide] of slides.entries()) {
      const d=wrap(i-x+count/2)-count/2;
      const visible=Math.abs(d)<1.7;
      slide.hidden=!visible;
      if(visible){
        slide.style.transform="translate3d("+d*stride+"px,0,0)";
        slide.style.opacity=1-Math.min(1,Math.abs(d))*.18;
        slide.style.setProperty("--copy",Math.min(1,Math.max(0,(.97-Math.abs(d))*2.65)));
      }
    }
  }
  const motion=spring(start,paint);
  function select(x){
    const i=wrap(x);
    if(selected===i)return;
    if(selected!==-1) change(i);
    selected=i;
    slides.forEach((s,j)=>{s.inert=i!==j;s.setAttribute("aria-hidden",String(i!==j));});
    dots.forEach((b,j)=>b.setAttribute("aria-pressed",String(i===j)));
    root.querySelector(".announcement").textContent=slides[i].querySelector("h1").textContent+", "+(i+1)+" of "+count;
  }
  function land(dest,speed){
    const flick=speed!=null && Math.abs(speed)>.65;
    select(dest);motion.to(dest,speed,.38,flick ? .84 : 1);
  }
  function measure(){
    stride=rail.getBoundingClientRect().width+parseFloat(getComputedStyle(rail).columnGap);
    paint(motion.x);
  }
  measure();select(start);
  const sizing=new ResizeObserver(measure);
  sizing.observe(rail);
  signal.addEventListener("abort",()=>{sizing.disconnect();motion.stop();},{once:true});
  root.addEventListener("click",e=>{
    const turn=e.target.closest("[data-turn]"),dot=e.target.closest("[data-dot]");
    if(turn) land(motion.target+Number(turn.dataset.turn));
    if(dot) land(motion.target+wrap(Number(dot.dataset.dot)-selected+count/2)-count/2);
    if(e.target===deck && !e.defaultPrevented){
      const rect=rail.getBoundingClientRect();
      if(e.clientX<rect.left-6) land(motion.target-1);
      if(e.clientX>rect.right+6) land(motion.target+1);
    }
  },{signal});
  root.addEventListener("keydown",e=>{
    if(!["ArrowLeft","ArrowRight"].includes(e.key))return;
    e.preventDefault();
    land(motion.target+(e.key==="ArrowLeft"?-1:1));
    dots[selected].focus({preventScroll:true});
  },{signal});
  track(deck,"x",()=>{
    motion.stop();base=motion.x;deck.classList.add("dragging");
  },dx=>{
    if(!reduced.matches) motion.set(base-dx/stride);
    else baseDrag=-dx/stride;
  },(speed,cancel)=>{
    deck.classList.remove("dragging");
    const v=cancel?0:Math.max(-6,Math.min(6,-speed/stride));
    const x=reduced.matches?base+baseDrag:motion.x;
    const projected=x+Math.max(-.86,Math.min(.86,v*.23));
    land(cancel?Math.round(base):Math.round(projected),v);
    baseDrag=0;
  },signal);
  return ()=>land(motion.target+wrap(-selected+count/2)-count/2);
}

export function navigation(nav) {
  const thumb=nav.querySelector(".selection");
  let x=0,width=1;
  function paint(){
    thumb.style.transform="translate3d("+x+"px,0,0) scaleX("+width/100+")";
  }
  const left=spring(0,v=>{x=v;paint();});
  const size=spring(0,v=>{width=v;paint();});
  let first=true;
  function place(instant){
    const item=nav.querySelector("a[aria-current]");
    if(!item)return;
    const method=first||instant?"set":"to";
    const to=item.offsetLeft,span=item.offsetWidth;
    if(method==="set" || left.target!==to)left[method](to);
    if(method==="set" || size.target!==span)size[method](span);
    first=false;
  }
  const resize=new ResizeObserver(()=>place(true));
  resize.observe(nav);
  return id=>{
    for(const a of nav.querySelectorAll("a")){
      if(a.hash==="#"+id)a.setAttribute("aria-current","page");
      else a.removeAttribute("aria-current");
    }
    place(false);
  };
}

export function sheetMotion(sheet){
  const compact=matchMedia("(max-width: 650px)");
  let height=1,origin=0,closing=false;
  function paint(y) {
    sheet.style.transform=compact.matches?"translate3d(0,"+y*height+"px,0)":"scale("+(1-.055*y)+")";
    sheet.style.opacity=compact.matches?"1":String(Math.min(1,1-y));
    sheet.style.setProperty("--shade",Math.min(1,Math.max(0,1-y)));
  }
  const slide=spring(1,paint,()=>{if(closing && sheet.open)sheet.close();});
  function dismiss(v){
    closing=true;slide.to(1,v,compact.matches ? .29 : .19);
  }
  sheet.addEventListener("cancel",e=>{e.preventDefault();dismiss();});
  sheet.addEventListener("close",()=>{if(!sheet.open)slide.stop();});
  sheet.addEventListener("click",e=>{
    if(e.target!==sheet)return;
    const r=sheet.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dismiss();
  });
  return {
    open(){
      closing=false;
      if(!sheet.open){
        const at=document.activeElement.getBoundingClientRect();
        sheet.style.transform="none";
        sheet.showModal();
        const r=sheet.getBoundingClientRect();
        const clamp=v=>Math.min(.95,Math.max(.05,v))*100+"%";
        sheet.style.transformOrigin=clamp((at.x+at.width/2-r.x)/r.width)+" "+clamp((at.y+at.height/2-r.y)/r.height);
        height=r.height+16;
        slide.set(reduced.matches?0:1);
      }
      slide.to(0,undefined,compact.matches ? .33 : .23);
      const beginDrag=()=>{
        closing=false;slide.stop();origin=slide.x;height=sheet.offsetHeight+16;
      };
      const drag=dy=>{
        const p=origin+dy/height;
        slide.set(p<0?p*.4/(1-p):p);
      };
      const release=(v,cancel)=>{
        const speed=cancel?0:v/height;
        if(!cancel && slide.x+speed*.18>.38)dismiss(speed);
        else slide.to(0,speed,.3,.94);
      };
      if(compact.matches){
        for(const area of sheet.querySelectorAll(".handle,.dialog-head"))track(area,"y",beginDrag,drag,release);
      }
    },
    dismiss
  };
}

// Move the old static content out of the reading order while it recedes.
// Neither the route change nor the next interaction waits for an animation.
export function pageMotion(main, tabs) {
  const shell=main.parentElement, exits=new Set();
  const depth={edit:1,profile:1,cloud:1,free:1,perform:2,take:2};
  const live=new Set(["perform","free","take","cloud"]);
  let arrival,flight;
  function direction(from,to) {
    if(tabs.includes(from) && tabs.includes(to))return Math.sign(tabs.indexOf(to)-tabs.indexOf(from));
    return Math.sign((depth[to]||0)-(depth[from]||0))||1;
  }
  function clearEntry(){
    arrival?.stop();arrival=null;
    shell.classList.remove("incoming");
    shell.style.transform=shell.style.opacity="";
  }
  function reset(){
    clearEntry();
    flight?.();
    for(const remove of exits)remove();
  }
  window.addEventListener("pagehide",reset);
  let width=innerWidth;
  window.addEventListener("resize",()=>{
    if(width===innerWidth)return;
    width=innerWidth;reset();
  });
  reduced.addEventListener("change",reset);

  function recede(box,alpha,distance,velocity) {
    const layer=document.createElement("div");
    layer.className="leaving-page";
    layer.inert=true;
    layer.setAttribute("aria-hidden","true");
    Object.assign(layer.style,{
      left:box.left+"px",top:box.top+"px",width:box.width+"px",
      paddingTop:getComputedStyle(main).paddingTop,opacity:alpha
    });
    // Move, never copy, form values and controls. Retire IDs so the router
    // and every label resolve only to controls on the incoming page.
    layer.append(...main.childNodes);
    for(const node of layer.querySelectorAll("[id]")){
      node.dataset.exit=node.id;
      node.removeAttribute("id");
    }
    shell.before(layer);
    function remove(){
      move.stop();fade.stop();layer.remove();exits.delete(remove);
    }
    const move=spring(0,x=>layer.style.transform="translate3d("+x+"px,0,0)");
    const fade=spring(alpha,a=>{
      layer.style.opacity=Math.max(0,a);
      if(a<.015)remove();
    },remove);
    // A quick reversal starts with the velocity the view had upon release.
    if(exits.size>=2)exits.values().next().value();
    exits.add(remove);
    move.to(-distance*.68,velocity,.34);
    fade.to(0,0,.23);
  }

  // Transfer the sleeve between a visible library tile and the score. Crop
  // around its centre so the art keeps its aspect ratio throughout the turn.
  function carry(source,target,fromRect) {
    if(!source?.isConnected || !target || !fromRect)return;
    const a=fromRect, b=target.getBoundingClientRect();
    if(![a,b].every(r=>r.width>40 && r.bottom>60 && r.top<innerHeight-20))return;
    const art=source.cloneNode(false);
    art.classList.remove("small","thumb");
    art.classList.add("cover-flight");
    const size=Math.max(a.width,a.height,b.width,b.height);
    const x1=a.x+a.width/2,y1=a.y+a.height/2;
    const x2=b.x+b.width/2,y2=b.y+b.height/2;
    Object.assign(art.style,{width:size+"px",height:size+"px",top:scrollY+"px",left:"0"});
    source.style.visibility=target.style.visibility="hidden";
    art.setAttribute("aria-hidden","true");
    document.body.append(art);
    let box=a;
    const move=spring(0,p=>{
      const w=a.width+(b.width-a.width)*p,h=a.height+(b.height-a.height)*p;
      const scale=Math.max(w,h)/size;
      const x=x1+(x2-x1)*p,y=y1+(y2-y1)*p;
      box={x:x-w/2,y:y-h/2,width:w,height:h,top:y-h/2,bottom:y+h/2};
      art.style.transform="translate3d("+x+"px,"+y+"px,0) scale("+scale+") translate(-50%,-50%)";
      art.style.clipPath="inset("+Math.max(0,(size-h/scale)/2)+"px "+Math.max(0,(size-w/scale)/2)+"px round "+Math.min(17,h*.14)/scale+"px)";
      if(p>.999)flight?.();
    });
    flight=()=>{
      move.stop();art.remove();
      source.style.visibility=target.style.visibility="";
      flight=null;
    };
    flight.box=()=>box;
    move.set(0);
    move.to(1,0,.32);
  }

  return (from,to,id,render)=>{
    const inMotion=flight?.box();
    flight?.();
    if(!from || from===to || reduced.matches || document.hidden){
      reset();render();return;
    }
    const dir=direction(from,to);
    const distance=dir*Math.min(44,Math.max(23,innerWidth*.033))*(tabs.includes(from)&&tabs.includes(to)?1:1.32);
    const tile=".sleeve .cover."+CSS.escape(id||"none"), jacket=".editor-title .cover.album";
    const source=to==="edit" ? main.querySelector(tile) : from==="edit"?main.querySelector(jacket):null;
    const start=inMotion || source?.getBoundingClientRect();
    const canRetire=!live.has(from) && !main.querySelector("video,canvas,audio,dialog[open]");
    const alpha=arrival?Number(shell.style.opacity):1;
    if(canRetire && alpha>.03)recede(main.getBoundingClientRect(),alpha,distance,arrival?.velocity||0);
    clearEntry();
    render();
    if(source)carry(source,main.querySelector(to==="edit"?jacket:tile),start);

    shell.classList.add("incoming");
    const opacity=canRetire?0:.4;
    arrival=spring(distance,x=>{
      shell.style.transform="translate3d("+x+"px,0,0)";
      shell.style.opacity=Math.min(1,opacity+(1-opacity)*(1-x/distance)*1.24);
    },clearEntry);
    arrival.set(distance);
    arrival.to(0,0,.35);
  };
}
