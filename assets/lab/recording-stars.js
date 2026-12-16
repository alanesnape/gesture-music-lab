// A self-contained output canvas, never attached to the interaction layer.
export function makeStarfield(ctx) {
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
  };
}
