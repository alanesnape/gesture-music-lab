// All voices are synthesized locally. Chords, bass and melody share one
// sample clock; a short diffuse stereo room lets the note releases overlap.
const hz=m=>440*2**((m-69)/12);
const spectra={
  bass:[1,.32,.13,.04,.016],
  felt:[1,.31,.13,.056,.027,.012,.006],
  nylon:[1,.44,.19,.08,.086,.041,.026,.01],
  bow:[1,.45,.29,.17,.104,.073,.038,.027,.015],
  velvet:[1,.17,.076,.023,.012],
  chime:[1,.14,.045,.13,.025,.014,.005],
  piano:[1,.38,.105,.064,.028,.016,.005,.009],
  tines:[1,.19,.031,.155,.01,.012,.052],
  pluck:[1,.54,.15,.12,.08,.026,.04,.02,.01],
  reed:[1,.17,.31,.095,.086,.034,.038],
  glass:[1,.28,.12,.08,.046,.015]
};
const palette={
  guitar:"nylon",cello:"bow",warmSynth:"felt",brightSynth:"glass",retroSynth:"reed",
  softPiano:"piano",dreamPad:"velvet",electricPiano:"tines",ambientBells:"chime",pluckedStrings:"pluck"
};
const clamp=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
function room(ctx){
  const size=Math.floor(ctx.sampleRate*1.9),b=ctx.createBuffer(2,size,ctx.sampleRate);
  let seed=2899;
  for(let ch=0;ch<2;ch++){
    const data=b.getChannelData(ch);
    let last=0;
    for(let i=Math.round(ctx.sampleRate*.021);i<size;i++){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      const t=i/ctx.sampleRate;
      last=.59*last+.41*(seed/2147483648-1);
      data[i]=last*Math.min(1,(t-.02)*39)*Math.exp(-3.65*t);
    }
  }
  return b;
}
export function ensemble(ctx,dest){
  const send=ctx.createGain(),space=ctx.createConvolver(),wet=ctx.createGain();
  space.buffer=room(ctx);
  wet.gain.value=.31;send.connect(space);space.connect(wet);wet.connect(dest);
  const waves=new Map(),parts=new Set(),leads=new Set();
  function wave(type){
    if(!waves.has(type)){
      const partials=[0,...spectra[type]];
      waves.set(type,ctx.createPeriodicWave(new Float32Array(partials.length),new Float32Array(partials)));
    }
    return waves.get(type);
  }
  function group(gain=1){
    const bus=ctx.createGain(),voices=new Set();
    bus.gain.value=gain;bus.connect(dest);bus.connect(send);
    let retired=false;
    const part={
      cut(at=ctx.currentTime,fade=.055){
        if(retired)return;
        retired=true;
        const t=Math.max(ctx.currentTime,at);
        bus.gain.setValueAtTime(gain,t);
        bus.gain.linearRampToValueAtTime(0,t+fade);
        for(const src of voices) {
          try{src.stop(t+fade+.004);}catch{}
        }
        parts.delete(part);leads.delete(part);
      },
      note(m,time,len,level,type="felt",pan=0,soft=false) {
        if(!Number.isFinite(m) || len<.025)return;
        const bow=type==="bow"||type==="velvet", bass=type==="bass";
        const attack=bow?Math.min(.22,len*.3):bass?.018:type==="nylon"?.004:.008;
        const release=bow?.62:bass?.18:type==="nylon"?.28:.45;
        const start=Math.max(ctx.currentTime,time),end=start+len;
        const env=ctx.createGain(),v=env.gain;
        const peak=level*(soft?.8:1)*clamp(1-(m-70)*.009,.7,1.12);
        v.setValueAtTime(0,start);
        v.linearRampToValueAtTime(peak,start+attack);
        if(bow){
          v.linearRampToValueAtTime(peak*.84,start+len*.74);
          v.linearRampToValueAtTime(peak*.59,end);
        }else{
          const dip=bass?.82:type==="nylon"?.58:.72;
          v.exponentialRampToValueAtTime(peak*dip,start+Math.min(.12,len*.6));
          const decay=bass?.52:type==="nylon"?2:type==="pluck"?3.1:type==="piano"?1.48:1.12;
          v.exponentialRampToValueAtTime(Math.max(.0001,peak*dip*Math.exp(-len*decay)),end);
        }
        v.exponentialRampToValueAtTime(.00002,end+release);
        const position=ctx.createStereoPanner();
        position.pan.value=clamp(pan,-.85,.85);
        env.connect(position);position.connect(bus);
        let count=0;
        function source(freq,kind,db,detune,short=false){
          const osc=ctx.createOscillator(),amp=ctx.createGain();
          osc.setPeriodicWave(wave(kind));osc.frequency.value=freq;
          osc.detune.setValueAtTime(detune+(short?3:0),start);
          if(short)osc.detune.setTargetAtTime(detune,start,.018);
          amp.gain.setValueAtTime(db,start);
          if(short)amp.gain.exponentialRampToValueAtTime(.0001,start+.16);
          osc.connect(amp);amp.connect(env);
          osc.start(start);osc.stop(short?start+.17:end+release+.003);
          count++;voices.add(osc);
          osc.onended=()=>{
            osc.disconnect();amp.disconnect();voices.delete(osc);
            if(!--count){env.disconnect();position.disconnect();}
            if(!voices.size){bus.disconnect();parts.delete(part);leads.delete(part);}
          };
        }
        const f=hz(m);
        source(f,type,1,0);
        if(bow)source(f,type,.42,4.2);
        else if(!bass && type!=="reed")source(f*2.002,"felt",type==="nylon"?.19:.14,1,true);
      }
    };
    parts.add(part);
    return part;
  }
  // Each template has its own touch and rhythmic subdivision. A player can
  // silence the written top line and improvise above this exact same band.
  function chord(step,tone,start,seconds,{solo=false,bodyOnly=false,level=1,elapsed=0}={}){
    const c=step.colour;
    if(!c)return null;
    const g=group(level),beat=seconds/step.beats,b=step.beats, t=palette[tone]||"felt";
    let target=g;
    const [id,mid]=[c.id,c.mid];
    const bow=id==="after-rain"||id==="tidal-glass";
    const jazz=id==="sunday-coffee", drive=id==="night-drive", pop=id==="electric-bloom";
    const guitar=id==="sunroom"||id==="paper-moons";
    const human=[0,.006,-.006,.009,-.004,.003];
    function put(m,k,len,volume,type,pan=0,delay=0){
      if(k<0 || k>=b-.0001)return;
      const dur=Math.min(len*beat,seconds-k*beat+.04);
      // Late gestures enter the phrase at the playhead. Skip expired notes
      // without pushing the rest of the melody past the next chord.
      const offset=k*beat+delay-elapsed;
      const remaining=dur+Math.min(offset,0);
      if(remaining>.025)target.note(m,start+Math.max(0,offset),Math.max(.05,remaining),volume,type,pan);
    }
    function roll(k,length,volume,type,width=.017,rev=false){
      const line=rev?[...mid].reverse():mid;
      line.forEach((m,i)=>put(m,k,length,volume*(i===line.length-1?1.05:.89),type,(i/(line.length-1)-.5)*.83,i*width));
    }
    function pick(arr,spacing,first=0){
      arr.forEach((idx,i)=>put(mid[idx%mid.length],i*spacing+first,1.28,
        [ .25,.164,.193,.146,.203,.175 ][i%6],t,i%2?.27:-.29,human[i%6]));
    }
    if(id==="first-light"){
      put(c.bass,0,b,.36,"bass");
      pick([0,1,2,1,3,2,0,1],.5);
      put(mid[0]+12,1.5,.75,.087,t,.17);
    }else if(id==="citrus-club"||id==="palm-radio"){
      // A bossa pattern anticipates the downbeat. The tropical part leaves
      // the entire beat clear for the bass and answers on each offbeat.
      const bossa=id==="citrus-club";
      put(c.bass,0,bossa?.8:1.28,.44,"bass");
      put(c.bass+12,bossa?1:1.5,.56,.26,"bass");
      if(bossa){
        roll(0,.47,.14,t,.012);
        roll(.75,.23,.12,t,.007,true);
        roll(1.5,.4,.15,t,.01);
        roll(2.25,.2,.09,t,.006,true);
      }else{
        for(let k=.5;k<b;k+=1)roll(k,.31,.121,t,.007,true);
        put(mid[2],.25,.19,.143,"nylon",-.37);
        put(mid[3],1.75,.19,.143,"nylon",.37);
      }
    }else if(id==="rose-window"||id==="snow-globe"){
      const bells=id==="snow-globe";
      for(let k=0;k<b;k+=3){
        put(c.bass,k,2.7,.37,"bass");
        roll(k,2.86,bells?.056:.089,bells?"velvet":t,.024);
        for(const up of [1,2]){
          put(mid[up],k+up,bells?.42:1.24,.135,"felt",up===1?-.36:.36);
          put(mid[up+1],k+up,bells?.42:1.12,.104,"felt",up===1?-.23:.23,.018);
        }
      }
    }else if(id==="cloud-drift"||id==="slow-orbit"){
      put(c.bass,0,b,.349,"bass");
      roll(0,b,.09,"velvet",.045,step.index%2===1);
      const spacing=id==="slow-orbit"?.75:1;
      [1,3,2,0,3,1].forEach((n,i)=>put(mid[n]+12,i*spacing+.5,1.44,.11,"chime",i%2?-.47:.47));
    }else if(id==="neon-steps"){
      for(let k=0;k<b;k++){
        put(c.bass,k,.6,.41,"bass");
        put(c.bass+12,k+.75,.23,.28,"bass");
        roll(k+.5,.29,.114,t,.004);
        put(mid[k%mid.length]+12,k+.25,.21,.1,"glass",k%2?.4:-.4);
      }
    }else if(id==="velvet-room"||id==="tape-loop"){
      const tape=id==="tape-loop";
      put(c.bass,0,1.3,.41,"bass");
      put(c.bass+7,1.5,.46,.22,"bass");
      roll(.012,.81,.148,t,tape?.032:.013);
      roll(tape?1.25:.75,.33,.108,t,.009,true);
      roll(tape?2:1.75,.8,.141,t,.015);
      if(tape)put(mid[1],.5,.62,.135,"velvet",-.4);
    }else if(id==="ember-train"||id==="sandcastle"){
      const quick=id==="ember-train";
      put(c.bass,0,1.46,.405,"bass");
      put(c.bass+12,1.5,1.32,.25,"bass");
      pick(quick?[0,1,3,0,2,1]:[0,2,3,1,3,2],.5);
      if(quick){
        roll(.75,.35,.08,t,.005,true);
        roll(2.25,.35,.08,t,.005,true);
      }
    }else if(drive || pop){
      for(let k=0;k<b-.01;k+=.5){
        put(c.bass+(k%1?12:0),k,.42,k%1?.22:.43,"bass");
        if(k%1)roll(k,.28,drive?.14:.115,t,.007,true);
      }
      roll(0,Math.min(b,2),.071,"velvet",.016);
      if(pop)pick([1,2,3,1,2,3,2,1],.5);
      else for(let k=.25;k<b;k+=1)put(mid.at(-1),k,.25,.12,"reed",.37);
    }else if(jazz){
      put(c.bass,0,1.14,.50,"bass");
      if(b>=2)put(c.bass+7,1,.76,.265,"bass");
      if(b>2)put(c.bass+12,2,.79,.29,"bass");
      roll(.02,.63,.195,t,.018);
      roll(2/3,.43,.12,t,.009,true);
      roll(1+2/3,.69,.164,t,.015);
      roll(2+2/3,.46,.15,t,.012,true);
    }else if(guitar){
      put(c.bass,0,1.8,.4,"bass");
      put(c.bass+12,0,.78,.215,t,-.14);
      if(id==="sunroom"){
        roll(.05,.98,.145,t,.024);roll(1,.7,.16,t,.013,true);
        put(mid[1],1.5,.62,.147,t,.24);roll(2,.85,.138,t,.015);
      }else{
        pick([0,2,1,3,2,1],.5);
        put(c.label.includes("/")?c.bass+3:c.bass+7,1.5,1.32,.25,"bass");
      }
    }else{
      put(c.bass,0,Math.min(b,3.3),.438,"bass");
      if(b>3.4)put(c.bass+12,3,b-3,.197,"bass");
      roll(0,b*.96,bow?.09:.076,bow?t:"velvet",.033);
      if(id==="blue-hour"){
        pick([0,1,3,2,4,1,3,2],.5,.016);
      }else if(id==="after-rain"){
        for(let k=0;k<b;k+=3){
          put(mid[0],k,2.8,.169,"bow",-.32);
          put(mid[2],k+1,1.94,.129,"felt",.21);
          put(mid.at(-1),k+2,1.34,.142,"felt",-.22);
        }
      }else{
        [0,.75,1.5,2.5,3,3.75,4.45].forEach((k,i)=>put(mid[[0,1,2,3,1,3,2][i]],k,1.55,.16,"chime",i%2?.32:-.3));
      }
    }
    if(!solo&&!bodyOnly){
      target=group(level);leads.add(target);
      const stopBacking=g.cut;
      g.cut=(...args)=>{stopBacking(...args);target.cut(...args);};
    }
    if(!solo&&!bodyOnly)for(let i=0;i<c.melody.length;i+=2){
      const k=c.melody[i],delta=(c.melody[i+2]??b)-k,pitch=c.melody[i+1];
      const type=bow?"felt":guitar?"nylon":jazz?"felt":drive?"glass":pop?"chime":t;
      put(pitch,k,Math.min(2.45,delta*.99+.09),[.347,.294,.27,.31,.24][i/2%5],type,.1,i?.008:.014);
    }
    return g;
  }
  function solo(m,velocity=1,pan=0,start=ctx.currentTime,id){
    const g=group();
    const guitar=id==="sunroom"||id==="paper-moons";
    const voice=guitar?"nylon":id==="night-drive"?"reed":id==="electric-bloom"?"glass":"felt";
    const sustain=voice==="reed"?.51:voice==="glass"?.71:1.22;
    g.note(m,start,sustain,(guitar?.49:.426)*velocity,voice,pan);
    if(!guitar)g.note(m+12,start+.007,.73,(id==="tidal-glass"?.126:.072)*velocity,"chime",pan*.5);
    return g;
  }
  return {chord,solo,dropLead(){for(const g of [...leads])g.cut(ctx.currentTime,.095);},stop(fade=.045){for(const g of [...parts])g.cut(ctx.currentTime,fade);},get count(){return parts.size;}};
}
