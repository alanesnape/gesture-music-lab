// All positions refer to the mirrored performer view, after camera framing.
// The editor, layout optimizer and live hit test share the same row-major map.
const left = .07, right = .49, top = .22, bottom = .78;

function grid(count) {
  if (!Number.isSafeInteger(count) || count < 1) return null;
  const columns = Math.min(4, count);
  const rows = Math.ceil(count / columns);
  return { columns, rows, width:(right-left)/columns, height:(bottom-top)/rows };
}

export function slotAt(stepOrSlots, x, y) {
  const count = stepOrSlots?.slots ?? stepOrSlots;
  const g = grid(count);
  if (!g || !Number.isFinite(x) || !Number.isFinite(y) ||
      x < left || x > right || y < top || y > bottom) return null;
  // On a shared edge select the next tile, including at decimal boundaries.
  const column = Math.min(g.columns-1, Math.floor((x-left)/g.width + 1e-12));
  const row = Math.min(g.rows-1, Math.floor((y-top)/g.height + 1e-12));
  const slot = row * g.columns + column;
  return slot < count ? slot : null;
}

export function slotCenter(slot, slots) {
  const g = grid(slots);
  if (!g || !Number.isInteger(slot) || slot < 0 || slot >= slots) return null;
  return {
    x:left + (slot % g.columns + .5)*g.width,
    y:top + (Math.floor(slot/g.columns) + .5)*g.height
  };
}

export function cues({slot, slots}) {
  const g = grid(slots);
  const position = !g || g.rows === 1 ? `tile ${slot+1}`
    : `row ${Math.floor(slot/g.columns)+1}, tile ${slot % g.columns+1}`;
  return { left:`Hold over ${position}`, right:"Pinch thumb and index" };
}

// Original miniature illustrations for the score, upcoming chord and idle
// stage. The diagrams are self-contained so cached songs also work offline.
const open = `M35 95 C35 80 23 83 21 64 L18 48
  C17 41 25 40 27 46 L31 59 L28 36 C27 29 36 28 37 35 L40 55
  L39 30 C39 23 48 23 48 30 L49 54 L52 34 C53 27 62 28 61 35
  L59 62 Q59 67 63 63 L71 54 C78 47 86 53 81 59 L70 74
  C66 81 57 85 57 95`;
const pinch = `M43 94 C42 82 32 80 25 67 L15 50 C11 42 19 39 24 45
  L33 57 Q37 62 38 55 Q39 39 34 38 Q30 36 24 42
  C19 47 12 41 17 35 Q31 17 45 38 L45 13 C45 5 55 5 55 13
  L56 46 L61 19 C62 12 72 14 71 21 L66 49 L75 30 C78 24 86 27 84 34
  L77 60 C73 77 64 81 65 94`;

function tiles({slot, slots}) {
  const g = grid(slots);
  if (!g) return "";
  const dx = Math.min(19, 76/g.columns), dy = Math.min(10, 20/g.rows);
  const x = 50 - g.columns*dx/2, y = 14 - g.rows*dy/2;
  return Array.from({length:slots}, (_,i) =>
    `<rect x="${x+dx*(i%g.columns)+1}" y="${y+dy*Math.floor(i/g.columns)}"
      width="${dx-2}" height="${dy*.8}" rx="${dy*.25}" fill="#b6e4ff"
      fill-opacity="${i === slot ? 1 : .22}"/>`).join("");
}

export function cueImage(step, side) {
  const select = side === "left";
  const color = select ? "#b6e4ff" : "#ffe5ad";
  const markers = select ? tiles(step) : `
    <circle cx="20" cy="43" r="13" fill="#ffcf77" fill-opacity=".3" stroke="#ffd484" stroke-width="2"/>
    <path d="M16 21l4 4 4-4M9 65l3-5 5 3" fill="none" stroke="#ffd484" stroke-width="2.5"/>`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100"
      stroke-linecap="round" stroke-linejoin="round">
    <linearGradient id="glow" x2="0" y2="1">
      <stop stop-color="${color}" stop-opacity=".55"/><stop offset="1" stop-color="${color}" stop-opacity=".06"/>
    </linearGradient>
    <path d="${select ? open : pinch}" stroke="${color}" stroke-width="2.4" fill="url(#glow)"/>
    <path d="${select ? 'M35 65Q49 62 57 69Q50 72 48 81' : 'M40 65Q47 68 49 78M43 63Q52 57 64 60'}"
      stroke="${color}" stroke-opacity=".68" stroke-width="1.6" fill="none"/>
    ${markers}</svg>`;
  return "data:image/svg+xml," + encodeURIComponent(svg);
}
