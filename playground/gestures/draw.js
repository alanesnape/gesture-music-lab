// Render only the latest snapshot. No inference, timeouts or state transitions here.
const colors = { Left: '#67ebcc', Right: '#ffac76' };
const paths = [[0,1,2,3,4],[5,6,7,8],[9,10,11,12],[13,14,15,16],[17,18,19,20],[0,5,9,13,17,0]];
const tips = [4,8,12,16,20];

export function draw(canvas, frame, mirror, video) {
  const w = canvas.clientWidth, h = canvas.clientHeight;
  const ratio = Math.min(devicePixelRatio, 2);
  if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
  }
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.fillStyle = '#101619';
  ctx.fillRect(0,0,w,h);
  const width = frame?.width || video?.videoWidth || 960;
  const height = frame?.height || video?.videoHeight || 600;
  const scale = Math.min(w/width, h/height);
  const ox = (w-width*scale)/2, oy = (h-height*scale)/2;
  const project = p => [ox+(mirror ? 1-p.x : p.x)*width*scale, oy+p.y*height*scale];

  if (video?.readyState >= 2) {
    ctx.save();
    if (mirror) { ctx.translate(w,0); ctx.scale(-1,1); }
    ctx.drawImage(video, ox, oy, width*scale, height*scale);
    ctx.restore();
    ctx.fillStyle = '#10161945';
    ctx.fillRect(0,0,w,h);
  } else {
    ctx.lineWidth = 1;
    for (let i = 0; i < 2; i++) {
      ctx.save();
      ctx.translate(w/2, h/2);
      if (i) ctx.rotate(Math.PI / 2);
      for (let x = -32 * Math.floor(w / 64); x <= w/2; x += 32) {
        ctx.strokeStyle = x ? '#ffffff0c' : '#ffffff1f';
        ctx.beginPath(); ctx.moveTo(x+.5,-w); ctx.lineTo(x+.5,w); ctx.stroke();
      }
      ctx.restore();
    }
  }

  function circle([x,y], r, color) {
    ctx.fillStyle = color;
    ctx.beginPath(); ctx.arc(x,y,r,0,Math.PI*2); ctx.fill();
  }
  function label(x,y,text,color) {
    ctx.font = '600 11px ui-monospace, monospace';
    ctx.textAlign = 'center';
    const a = ctx.measureText(text).width/2 + 9;
    x = Math.max(a+3,Math.min(w-a-3,x));
    ctx.fillStyle = '#151e21ed';
    ctx.strokeStyle = color+'66';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.roundRect(x-a,y-11,2*a,22,6); ctx.fill(); ctx.stroke();
    ctx.fillStyle = color;
    ctx.fillText(text,x,y+3.5);
  }
  if (!frame?.hands.length) {
    ctx.fillStyle = '#ffffff';
    ctx.font = '14px system-ui';
    ctx.textAlign = 'center';
    ctx.fillText(frame?.ambiguous ? 'Separate your hands' : 'Waiting for hands',w/2,h/2);
    return;
  }
  if (frame.distance !== null) {
    const [a,b] = frame.hands.map(hand => project(hand.center));
    ctx.beginPath(); ctx.setLineDash([4,6]);
    ctx.strokeStyle = '#dae9ed7a';
    ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke();
    ctx.setLineDash([]);
    if (w > 450 && Math.hypot(a[0]-b[0],a[1]-b[1]) > 110) {
      label((a[0]+b[0])/2,(a[1]+b[1])/2,frame.distance.toFixed(3),'#c1d0d4');
    }
  }
  for (const hand of frame.hands) {
    const color = colors[hand.handedness];
    const points = hand.landmarks.map(project);
    const center = project(hand.center);
    const unit = Math.max(0.68,Math.min(1.25,w/670));
    if (!video) {
      const r = w*.3;
      const glow = ctx.createRadialGradient(...center,0,...center,r);
      glow.addColorStop(0,color+'1a'); glow.addColorStop(1,color+'00');
      ctx.fillStyle = glow; ctx.fillRect(0,0,w,h);
    }
    ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    for (const chain of paths) {
      ctx.beginPath();
      chain.forEach((index,i) => {
        if (i) ctx.lineTo(...points[index]); else ctx.moveTo(...points[index]);
      });
      if (chain.at(-1) === 0) { ctx.fillStyle = color+'15'; ctx.fill(); }
      ctx.lineWidth = 5*unit; ctx.strokeStyle = '#10161987'; ctx.stroke();
      ctx.lineWidth = 2.3*unit; ctx.strokeStyle = color; ctx.stroke();
    }
    points.forEach((p,i) => {
      const top = tips.includes(i);
      if (top) circle(p,10*unit,color+'28');
      circle(p,(top?6:4.7)*unit,'#102125');
      circle(p,(top?4.4:3.1)*unit,top?'#faffff':color);
    });
    if (hand.pinchStrength > .15) {
      const a = points[4], b = points[8];
      const middle = [(a[0]+b[0])/2,(a[1]+b[1])/2];
      ctx.strokeStyle = color; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(...middle,unit*(8+hand.pinchStrength*9),0,Math.PI*2*hand.pinchStrength); ctx.stroke();
    }
    circle(center,3,color);
    label(points[0][0],Math.min(h-48,Math.max(54,points[0][1]+26)),hand.handedness+'  #'+hand.id,color);
  }
}
