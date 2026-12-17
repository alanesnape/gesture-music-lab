// Lucide & Feather, see LUCIDE-LICENSE.txt. Only the paths used by this app are bundled.
const paths = {
  "Cloud": '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
  "House": "<path d=\"M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8\"/><path d=\"M3 10a2 2 0 0 1 .709-1.528l7-6a2 2 0 0 1 2.582 0l7 6A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z\"/>",
  "LibraryBig": "<rect width=\"8\" height=\"18\" x=\"3\" y=\"3\" rx=\"1\"/><path d=\"M7 3v18\"/><path d=\"M20.4 18.9c.2.5-.1 1.1-.6 1.3l-1.9.7c-.5.2-1.1-.1-1.3-.6L11.1 5.1c-.2-.5.1-1.1.6-1.3l1.9-.7c.5-.2 1.1.1 1.3.6Z\"/>",
  "MessageCircle": "<path d=\"M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719\"/>",
  "Settings2": "<path d=\"M14 17H5\"/><path d=\"M19 7h-9\"/><circle cx=\"17\" cy=\"17\" r=\"3\"/><circle cx=\"7\" cy=\"7\" r=\"3\"/>",
  "Settings": "<path d=\"M9.671 4.136a2.34 2.34 0 0 1 4.659 0 2.34 2.34 0 0 0 3.319 1.915 2.34 2.34 0 0 1 2.33 4.033 2.34 2.34 0 0 0 0 3.831 2.34 2.34 0 0 1-2.33 4.033 2.34 2.34 0 0 0-3.319 1.915 2.34 2.34 0 0 1-4.659 0 2.34 2.34 0 0 0-3.32-1.915 2.34 2.34 0 0 1-2.33-4.033 2.34 2.34 0 0 0 0-3.831A2.34 2.34 0 0 1 6.35 6.051a2.34 2.34 0 0 0 3.319-1.915\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>",
  "Check": "<path d=\"M20 6 9 17l-5-5\"/>",
  "Plus": "<path d=\"M5 12h14\"/><path d=\"M12 5v14\"/>",
  "Minus": "<path d=\"M5 12h14\"/>",
  "ChevronDown": "<path d=\"m6 9 6 6 6-6\"/>",
  "ChevronLeft": "<path d=\"m15 18-6-6 6-6\"/>",
  "ChevronRight": "<path d=\"m9 18 6-6-6-6\"/>",
  "ArrowLeft": "<path d=\"m12 19-7-7 7-7\"/><path d=\"M19 12H5\"/>",
  "Guitar": "<path d=\"m11.9 12.1 4.514-4.514\"/><path d=\"M20.1 2.3a1 1 0 0 0-1.4 0l-1.114 1.114A2 2 0 0 0 17 4.828v1.344a2 2 0 0 1-.586 1.414A2 2 0 0 1 17.828 7h1.344a2 2 0 0 0 1.414-.586L21.7 5.3a1 1 0 0 0 0-1.4z\"/><path d=\"m6 16 2 2\"/><path d=\"M8.23 9.85A3 3 0 0 1 11 8a5 5 0 0 1 5 5 3 3 0 0 1-1.85 2.77l-.92.38A2 2 0 0 0 12 18a4 4 0 0 1-4 4 6 6 0 0 1-6-6 4 4 0 0 1 4-4 2 2 0 0 0 1.85-1.23z\"/>",
  "Disc3": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M6 12c0-1.7.7-3.2 1.8-4.2\"/><circle cx=\"12\" cy=\"12\" r=\"2\"/><path d=\"M18 12c0 1.7-.7 3.2-1.8 4.2\"/>",
  "Music": "<path d=\"M9 18V5l12-2v13\"/><circle cx=\"6\" cy=\"18\" r=\"3\"/><circle cx=\"18\" cy=\"16\" r=\"3\"/>",
  "NotebookPen": "<path d=\"M13.4 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7.4\"/><path d=\"M2 6h4\"/><path d=\"M2 10h4\"/><path d=\"M2 14h4\"/><path d=\"M2 18h4\"/><path d=\"M21.378 5.626a1 1 0 1 0-3.004-3.004l-5.01 5.012a2 2 0 0 0-.506.854l-.837 2.87a.5.5 0 0 0 .62.62l2.87-.837a2 2 0 0 0 .854-.506z\"/>",
  "Trash2": "<path d=\"M10 11v6\"/><path d=\"M14 11v6\"/><path d=\"M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6\"/><path d=\"M3 6h18\"/><path d=\"M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2\"/>",
  "RotateCcw": "<path d=\"M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8\"/><path d=\"M3 3v5h5\"/>",
  "Copy": "<rect width=\"14\" height=\"14\" x=\"8\" y=\"8\" rx=\"2\" ry=\"2\"/><path d=\"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2\"/>",
  "Save": "<path d=\"M15.2 3a2 2 0 0 1 1.4.6l3.8 3.8a2 2 0 0 1 .6 1.4V19a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2z\"/><path d=\"M17 21v-7a1 1 0 0 0-1-1H8a1 1 0 0 0-1 1v7\"/><path d=\"M7 3v4a1 1 0 0 0 1 1h7\"/>",
  "Download": "<path d=\"M12 15V3\"/><path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\"/><path d=\"m7 10 5 5 5-5\"/>",
  "Pencil": "<path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\"/><path d=\"m15 5 4 4\"/>",
  "FileMusic": "<path d=\"M11.65 22H18a2 2 0 0 0 2-2V8a2.4 2.4 0 0 0-.706-1.706l-3.588-3.588A2.4 2.4 0 0 0 14 2H6a2 2 0 0 0-2 2v10.35\"/><path d=\"M14 2v5a1 1 0 0 0 1 1h5\"/><path d=\"M8 20v-7l3 1.474\"/><circle cx=\"6\" cy=\"20\" r=\"2\"/>",
  "CircleCheck": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"m9 12 2 2 4-4\"/>",
  "Send": "<path d=\"M14.536 21.686a.5.5 0 0 0 .937-.024l6.5-19a.496.496 0 0 0-.635-.635l-19 6.5a.5.5 0 0 0-.024.937l7.93 3.18a2 2 0 0 1 1.112 1.11z\"/><path d=\"m21.854 2.147-10.94 10.939\"/>",
  "MoveRight": "<path d=\"M18 8L22 12L18 16\"/><path d=\"M2 12H22\"/>",
  "Monitor": "<rect width=\"20\" height=\"14\" x=\"2\" y=\"3\" rx=\"2\"/><line x1=\"8\" x2=\"16\" y1=\"21\" y2=\"21\"/><line x1=\"12\" x2=\"12\" y1=\"17\" y2=\"21\"/>",
  "Smartphone": "<rect width=\"14\" height=\"20\" x=\"5\" y=\"2\" rx=\"2\" ry=\"2\"/><path d=\"M12 18h.01\"/>",
  "CircleHelp": "<circle cx=\"12\" cy=\"12\" r=\"10\"/><path d=\"M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3\"/><path d=\"M12 17h.01\"/>",
  "Waves": "<path d=\"M2 6c.6.5 1.2 1 2.5 1C7 7 7 5 9.5 5c2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1\"/><path d=\"M2 12c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1\"/><path d=\"M2 18c.6.5 1.2 1 2.5 1 2.5 0 2.5-2 5-2 2.6 0 2.4 2 5 2 2.5 0 2.5-2 5-2 1.3 0 1.9.5 2.5 1\"/>",
  "Radio": "<path d=\"M16.247 7.761a6 6 0 0 1 0 8.478\"/><path d=\"M19.075 4.933a10 10 0 0 1 0 14.134\"/><path d=\"M4.925 19.067a10 10 0 0 1 0-14.134\"/><path d=\"M7.753 16.239a6 6 0 0 1 0-8.478\"/><circle cx=\"12\" cy=\"12\" r=\"2\"/>",
  "Keyboard": "<path d=\"M10 8h.01\"/><path d=\"M12 12h.01\"/><path d=\"M14 8h.01\"/><path d=\"M16 12h.01\"/><path d=\"M18 8h.01\"/><path d=\"M6 8h.01\"/><path d=\"M7 16h10\"/><path d=\"M8 12h.01\"/><rect width=\"20\" height=\"16\" x=\"2\" y=\"4\" rx=\"2\"/>"
};

// GestureLab's music controls use a 24-unit grid. Primary controls use solid
// shapes so that they also read on top of the cover art at small sizes.
const solid = shape => `<g fill="currentColor" stroke="none" fill-rule="evenodd">${shape}</g>`;
const line = (d, weight = 2.3) => `<path fill="none" stroke-width="${weight}" d="${d}"/>`;
const dot = (x,y,r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
const star = '<path d="M18 1.4Q18.7 5.6 22.9 6.4Q18.7 7.2 18 11.4Q17.3 7.2 13.1 6.4Q17.3 5.6 18 1.4Z"/>';
const note = '<path d="M9.9 5.3c0-.9.7-1.5 1.6-1.5h1.4c-1.9 2.7-1.3 4.4 1.4 5.5l1.9.8c1.6.7 2.3 2.4 1.6 4.4-1.4-1.8-3.4-2.1-5.2-2.6v5.4c0 2.8-2.7 5.1-6 5.1-2.7 0-4.6-1.5-4.6-3.6 0-3.5 4.5-5.8 7.9-4.7Z"/>';
const grooves = 'M5.3 11.7a6.8 6.8 0 0 1 6.4-6.4M18.7 12.3a6.8 6.8 0 0 1-6.4 6.4';
const music = {
  Vinyl: '<circle cx="12" cy="12" r="9.8"/>'+line(grooves,1.8)+solid(dot(12,12,2.3)),
  Compose: solid(star)+line('M11 17V4.8m0 3.2c0 3.7 5.4 2.3 6.2 5.9',2.5)+
    '<ellipse cx="7.3" cy="18.1" rx="4.1" ry="3.1" transform="rotate(-19 7.3 18.1)"/>',
  Studio: line('M3 5v14M7.6 3.5v17M12.5 6.1l3.9-1.4a1 1 0 0 1 1.3.7l4 12.6a1 1 0 0 1-.6 1.3l-3.9 1.3a1 1 0 0 1-1.3-.6l-4-12.7a1 1 0 0 1 .6-1.2Z'),
  Play: solid('<path d="M5.3 4.8c0-2 2.1-3.1 3.8-2.1l12 7.2c1.6 1 1.6 3.2 0 4.2l-12 7.2c-1.7 1-3.8-.1-3.8-2.1Z"/>'),
  Pause: solid('<rect x="5" y="3" width="5.2" height="18" rx="1.8"/><rect x="13.8" y="3" width="5.2" height="18" rx="1.8"/>'),
  Square: solid('<rect x="4" y="4" width="16" height="16" rx="3.5"/>'),
  Hand: solid('<path d="M7 11V5.1a1.35 1.35 0 0 1 2.7 0v5.3a.6.6 0 0 0 1.2 0V3.1a1.4 1.4 0 0 1 2.8 0v7a.6.6 0 0 0 1.2 0V4.4a1.35 1.35 0 0 1 2.7 0v6.7a.6.6 0 0 0 1.2 0V7.6a1.3 1.3 0 0 1 2.6 0v6.8c0 5-3.1 8.2-7.8 8.2-3.1 0-5.4-1.5-7.4-4L2 13.3c-1.4-1.8.9-3.7 2.6-2.3L7 13.1Z" transform="rotate(-8 12 12)"/>'),
  Piano: solid('<path d="M5 3h14a3 3 0 0 1 3 3v12a3 3 0 0 1-3 3H5a3 3 0 0 1-3-3V6a3 3 0 0 1 3-3ZM7 5v8h1v6h1.5v-6h1V5Zm6.5 0v8h1v6H16v-6h1V5Z"/>'),
  Headphones: line('M2.5 15v-3a9.5 9.5 0 0 1 19 0v3',2.5)+solid('<rect x="1.3" y="11" width="7" height="10.3" rx="2.9"/><rect x="15.7" y="11" width="7" height="10.3" rx="2.9"/>'),
  Remix: line('M2.5 17.6h1.9c6.6 0 8-11.2 14.2-11.2h2M2.5 6.4h1.9c2.2 0 3.7 1.1 5 2.6m5.3 6.2c1.3 1.6 2.5 2.4 4.1 2.4h1.8M18 3.1l3.4 3.3L18 9.7m0 4.6 3.4 3.3-3.4 3.3',2.5),
  Bookmark: '<path d="M4.9 6a3 3 0 0 1 3-3h8.2a3 3 0 0 1 3 3v14c0 .9-.9 1.4-1.7.9L12 17.3l-5.4 3.6c-.8.5-1.7 0-1.7-.9Z"/>',
  Search: '<circle cx="10.4" cy="10.4" r="7.5"/>'+line('m16.1 16.1 5 5',2.8),
  UserRound: solid(dot(12,7.1,4.9)+'<path d="M12 13.6c5.4 0 9 2.8 9 6.3 0 1.3-1.1 1.9-2.3 1.9H5.3C4.1 21.8 3 21.2 3 19.9c0-3.5 3.6-6.3 9-6.3Z"/>'),
  AudioLines: line('M2.5 10v4m4.8-8v12M12 2.8v18.4m4.7-13.7v9m4.8-6.5v4',2.9),
  Generate: solid(star+note),
  Music2: solid('<path d="M10.9 3.7a1.6 1.6 0 0 1 2.4-1.4l6.2 3.4c2.1 1.2 2.5 3.7 1.8 6l-7.6-3.9v9.5c0 2.8-2.8 5-6.1 5-2.8 0-4.7-1.7-4.7-3.8 0-3.6 4.5-5.8 8-4.7Z"/>'),
  SlidersHorizontal: line('M3 6.8h3m5.8 0H21M3 17.2h9.2m5.8 0h3')+dot(8.9,6.8,2.8)+dot(15.1,17.2,2.8),
  Volume2: solid('<path d="M3.6 8h3l4.5-4a1.3 1.3 0 0 1 2.1 1v14a1.3 1.3 0 0 1-2.1 1l-4.5-4h-3c-1.1 0-1.9-.8-1.9-2V10c0-1.2.8-2 1.9-2Z"/>')+line('M16 8.5a5.5 5.5 0 0 1 0 7m3-10.1a10 10 0 0 1 0 13.2',2),
  Camera: solid('<rect x="1.6" y="5" width="14.4" height="14" rx="3.5"/><path d="m17.7 9.2 3.2-2.1c.9-.6 1.8-.3 1.8.9v8c0 1.2-.9 1.5-1.8.9l-3.2-2.1Z"/>'),
  Fullscreen: line('M3.5 9V5.5a2 2 0 0 1 2-2H9m6 0h3.5a2 2 0 0 1 2 2V9m0 6v3.5a2 2 0 0 1-2 2H15m-6 0H5.5a2 2 0 0 1-2-2V15'),
  Mic2: solid('<rect x="8" y="1" width="8" height="14" rx="4"/>')+line('M4.7 11.4a7.3 7.3 0 0 0 14.6 0M12 19v3'),
  Share2: solid(dot(5,12,3.5)+dot(18.5,5.1,3.5)+dot(18.5,18.9,3.5))+line('M6 12 18 5.5M6 12l12 6.5'),
  Ellipsis: solid(dot(4.5,12,2.1)+dot(12,12,2.1)+dot(19.5,12,2.1)),
  LayoutGrid: solid([2,13].flatMap(x=>[2,13].map(y=>`<rect x="${x}" y="${y}" width="9" height="9" rx="2.4"/>`)).join('')),
  List: solid(dot(3.4,5,1.7)+dot(3.4,12,1.7)+dot(3.4,19,1.7))+line('M8.8 5H21M8.8 12H21M8.8 19H21',2.6),
  ListMusic: line('M3 5.3h10M3 11h7M3 16.7h4M18 17V4l3.5 2')+solid('<ellipse cx="14.8" cy="17.9" rx="4.4" ry="3.5" transform="rotate(-18 14.8 17.9)"/>'),
  Sparkles: solid(star+'<path d="M9 4Q10 12 17.7 13.5Q10 15 9 23Q8 15 .3 13.5Q8 12 9 4Z"/>'+dot(19.4,19.3,1.7)),
  Folder: line('M3 7a3 3 0 0 1 3-3h3l3 3h6a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3Z'),
  X: line('M5.5 5.5l13 13m0-13-13 13',2.5)
};

// Selection is driven by aria-current. The cut-outs keep their contrast
// against both navigation materials, without hard-coded background colors.
const selected = {
  Vinyl: solid('<path d="M12 1a11 11 0 1 0 0 22 11 11 0 1 0 0-22ZM12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 1 0 0-7.6ZM4 11.5A8 8 0 0 1 11.5 4l.1 1.9A6.1 6.1 0 0 0 5.9 11.6ZM20 12.5a8 8 0 0 1-7.5 7.5l-.1-1.9a6.1 6.1 0 0 0 5.7-5.7Z"/>'+dot(12,12,1.4)),
  Compose: music.Generate,
  Studio: line('M3.2 5v14M8.6 3.5v17',3.6)+solid('<rect x="14" y="4" width="7" height="17" rx="1.8" transform="rotate(-18 17.5 12.5)"/>')
};

export function icon(name, size = 21) {
  const custom = Object.hasOwn(music, name);
  let shape = custom ? music[name] : paths[name];
  if (Object.hasOwn(selected, name)) {
    shape = `<g class="resting">${shape}</g><g class="selected">${selected[name]}</g>`;
  }
  return `<svg class="icon${custom ? " music-icon" : ""}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${shape}</svg>`;
}
