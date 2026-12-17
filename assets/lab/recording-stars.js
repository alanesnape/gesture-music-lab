// A self-contained output canvas, never attached to the interaction layer.
export function makeStarfield(ctx, readChord, readGuide) {
  const {width:w, height:h} = ctx.canvas;
  const size = Math.min(w,h);
  const backing = document.createElement("canvas");
  backing.width = w;
  backing.height = h;
  const sky = backing.getContext("2d", {alpha:false});
  let seed = 48317;
  function random() {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  }
  function glow(c, x, y, radius, color) {
    const gradient = c.createRadialGradient(x,y,0,x,y,radius);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, color.slice(0,7) + "00");
    c.fillStyle = gradient;
    c.fillRect(x-radius, y-radius, 2*radius, 2*radius);
  }
  sky.fillStyle="#030714";
  sky.fillRect(0,0,w,h);
  glow(sky,w*.08,h*.77,size*.79,"#073d777a");
  glow(sky,w*.85,h*.25,size*.7,"#3c287d94");
  glow(sky,w*.54,h*.46,size*.55,"#162e5cb0");
  const palette = ["#c8eaff","#ffffff","#b3beff","#ffe8c6"];
  // Three static depths with sparse, brighter, slowly drifting foreground stars.
  for (let i=0;i<2100;i++) {
    const x = random()*w, y = random()*h;
    const r = .3 + random()**5 * 1.35, color = palette[i%4];
    sky.globalAlpha = .18 + random()*.65;
    if (r>1.45) glow(sky,x,y,8,color+"82");
    sky.fillStyle = color;
    sky.beginPath(); sky.arc(x,y,r,0,2*Math.PI); sky.fill();
  }
  const stars = Array.from({length:185}, (_,i) => ({
    x:random()*w, y:random()*h, z:1+random()*2, band:i%5, phase:random()*Math.PI*2
  }));
  const bands = [0,0,0,0,0];
  const reduced = globalThis.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
  const shades = ["#68d8ff","#89acff","#a09dff","#dca5ff","#ffb8ae"];
  const wave = ctx.createLinearGradient(0,0,w,h*.35);
  for (let i=0; i<5; i++) wave.addColorStop(i/4, shades[i]);
  const font='-apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif';
  // This is the target timeline, independent of what is actually sounding.
  // Use the stage clock even when the recording starts mid-chord or pauses.
  function timing(cue) {
    if (!cue?.step || !(cue.beats>0) ||
        !["count","playing","paused"].includes(cue.phase)) return;
    const count=cue.beat<0, paused=cue.phase==="paused";
    const final=!count && !paused && cue.remaining<=2;
    const accent=cue.matching && !count && !paused ? "#81f4d2" : "#9edfff";
    const width=Math.min(w*.91,size*1.32), x=(w-width)/2;
    const y=h*.931-size*.166, pad=size*.036, inner=width-pad*2;
    const beats=count ? 4 : cue.beats;
    const elapsed=count ? Math.max(0,4+cue.beat) : cue.within;
    const progress=Math.min(1,Math.max(0,elapsed/beats));
    const current=Math.min(beats,1+Math.floor(elapsed));
    const text=paused?"Paused":count?"Get ready  "+cue.countIn:
      beats%1 && elapsed>=Math.floor(beats)?"Last ½ beat":"Beat "+current+" of "+beats;
    const next=cue.next?(final?"Prepare  ":"Next  ")+cue.next.chord:final?"Finish":"Last chord";
    ctx.save();
    ctx.translate(x,y);
    ctx.fillStyle="#07132ade";ctx.strokeStyle="#d9efff42";ctx.lineWidth=size*.0016;
    ctx.beginPath();ctx.roundRect(0,0,width,size*.166,size*.036);ctx.fill();ctx.stroke();
    ctx.textBaseline="middle";
    ctx.font=`600 ${size*.036}px ${font}`;
    ctx.fillStyle="#f6fbff";ctx.textAlign="left";
    ctx.fillText("Target  "+cue.step.chord,pad,size*.057,inner*.30);
    ctx.fillStyle=accent;ctx.textAlign="center";
    ctx.fillText(text,width/2,size*.057,inner*.36);
    ctx.textAlign="right";ctx.fillStyle=final?"#ffda94":"#d1dcf6";
    ctx.fillText(next,width-pad,size*.057,inner*.30);

    // The last segment may represent half a beat. Draw proportional lengths.
    const gap=size*.008, top=size*.105, height=size*.017;
    ctx.beginPath();
    for (let i=0;i<beats;i++){
      const a=inner*i/beats, b=inner*Math.min(1,(i+1)/beats);
      ctx.roundRect(pad+a,top,b-a-(b<inner?gap:0),height,height/2);
    }
    ctx.clip();
    ctx.fillStyle="#435272";ctx.fillRect(pad,top,inner,height);
    ctx.fillStyle=accent;ctx.fillRect(pad,top,inner*progress,height);
    ctx.restore();
  }
  let chord=null, began=0, lastSound=0;
  // Burn the played harmony into the movie itself, including exported files.
  // The note lights follow the mix. A brief release bridges changes of pose.
  function performance(elapsed, strength) {
    const played = readChord?.();
    if (played && strength>1e-5) {
      if (chord?.name!==played.name || elapsed-lastSound>250) began=elapsed;
      chord=played;
      lastSound=elapsed;
    }
    if (!chord || elapsed-lastSound>250) return;
    const age=elapsed-began;
    const fade=Math.min(1,age/75,1-(elapsed-lastSound)/250);
    const x=w*.5,y=h*.5-size*.04;
    const attack=reduced?0:Math.max(0,1-age/420);
    ctx.save();
    ctx.globalAlpha=fade;
    glow(ctx,x,y,size*.37,"#07112bcb");
    ctx.textAlign="center";
    ctx.textBaseline="middle";
    ctx.font=`620 ${size*(.156+.008*attack)}px ${font}`;
    ctx.fillStyle="#ffffff";
    ctx.shadowColor="#779eff99";ctx.shadowBlur=size*.035;
    ctx.fillText(chord.name,x,y,size*.85);
    ctx.shadowBlur=0;
    const tones=chord.tones.slice(0,6), row=y+size*.16;
    ctx.font=`560 ${size*.044}px ${font}`;
    for(let i=0;i<tones.length;i++){
      const px=x+(i-(tones.length-1)/2)*size*.132;
      const energy=reduced?.4:bands[i%5];
      const r=size*(.047+energy*.009);
      const color=shades[i%5];
      glow(ctx,px,row,r*(1.7+attack*.4),color+"48");
      ctx.strokeStyle=color;
      ctx.fillStyle="#07142cbd";
      ctx.lineWidth=size*.002;
      ctx.beginPath();ctx.arc(px,row,r,0,2*Math.PI);ctx.fill();ctx.stroke();
      ctx.fillStyle="#fff";
      ctx.fillText(tones[i],px,row+size*.002,r*1.6);
    }
    ctx.restore();
  }
  return (elapsed, strength, spectrum, binHz) => {
    const t = elapsed * (reduced ? .00007 : .00042);
    const edges = [40,145,350,850,1900,6500];
    for (let k=0;k<bands.length;k++) {
      let energy=0;
      for (let i=Math.ceil(edges[k]/binHz);i<edges[k+1]/binHz && i<spectrum.length;i++) {
        energy=Math.max(energy,spectrum[i]/255);
      }
      bands[k] += (energy-bands[k]) * (energy>bands[k] ? .32 : .08);
    }
    ctx.globalAlpha=1;
    ctx.drawImage(backing,0,0);
    ctx.globalCompositeOperation="lighter";
    const amp = reduced ? strength*.16 : strength;
    ctx.globalAlpha=.35+Math.min(.65,amp*2);
    glow(ctx,w*.32,h*.52,size*.48,"#145da675");
    glow(ctx,w*.69,h*.46,size*.5,"#87208458");
    // Each filament bends independently with the actual spectrum of the mix.
    ctx.strokeStyle=wave;
    const falloff = size * (reduced ? .035 : .092);
    for (let i=0; i<50; i++) {
      const z = i/49 - .5;
      const power = bands[i%5];
      ctx.globalAlpha=(.052+power*.094) * (1-Math.abs(z)*1.4);
      ctx.beginPath();
      for(let n=0;n<=116;n++) {
        const u=n/116, phase=u*6.28;
        const center=h*(.61-.22*u) + size*.036*Math.sin(phase*1.4-t);
        const envelope = Math.sin(u*Math.PI);
        const flutter = Math.sin(phase*2.1 + z*2.7 + t*1.9) * (.5+power);
        const y = center + falloff*envelope*(flutter + z*(1+Math.cos(phase*2.7-t*1.5))) +
          size*.026*Math.sin(phase+z*5-t);
        ctx.lineTo(u*w,y);
      }
      ctx.stroke();
    }
    for (const s of stars) {
      const x=(s.x+t*6*s.z)%w, y=(s.y+Math.sin(t+s.phase)*3*s.z+h)%h;
      const strength=bands[s.band];
      ctx.globalAlpha=(.44+.24*Math.sin(t*2+s.phase))*(.7+strength*.3);
      if (s.z>2.4) glow(ctx,x,y,5+s.z*2,shades[s.band]+"b6");
      ctx.fillStyle=palette[s.band%4];
      ctx.beginPath();ctx.arc(x,y,s.z*(.46+strength*.35),0,2*Math.PI);ctx.fill();
    }
    ctx.globalAlpha=1;
    ctx.globalCompositeOperation="source-over";
    performance(elapsed,strength);
    timing(readGuide?.());
  };
}
