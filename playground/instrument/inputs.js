import { el } from './panel.js';
import { midiEvent } from '../../src/engine/music/performance.js';

// Request input-only access on demand. Hot-unplug and port changes release
// the affected channels without silencing notes from the keyboard or camera.
export function midiInput({ enable, perform, notify }) {
  const button = el('midi');
  let access, generation = 0;
  const attached = new Set();
  const release = input => {
    for (let ch = 0; ch < 16; ch++) {
      perform({ type: 'releaseSource', source: `midi/${input.id}/${ch}` });
    }
    perform({ type: 'control', name: 'bend', value: 0 });
    input.onmidimessage = null;
    input.close().catch(() => {});
    attached.delete(input);
  };
  const refresh = () => {
    for (const input of attached) {
      if (input.state === 'disconnected' || !access.inputs.has(input.id)) release(input);
    }
    for (const input of access.inputs.values()) {
      if (attached.has(input) || input.state === 'disconnected') continue;
      attached.add(input);
      input.onmidimessage = ({ data }) => {
        const event = midiEvent(data, input.id);
        if (event && !document.hidden) perform(event);
      };
    }
    button.title = attached.size + ' MIDI input(s) connected';
    if (!attached.size) notify('MIDI enabled. Connect an input device to play.');
    else notify('');
  };
  const close = () => {
    generation++;
    if (access) access.onstatechange = null;
    access = null;
    for (const input of attached) release(input);
    button.setAttribute('aria-pressed', 'false');
    button.title = 'Connect a MIDI input';
    notify('');
  };
  button.onclick = async () => {
    if (access || button.getAttribute('aria-pressed') === 'true') return close();
    if (!navigator.requestMIDIAccess) return notify('Web MIDI is unavailable. You can play with the keyboard or touch.');
    const turn = ++generation;
    button.setAttribute('aria-pressed', 'true');
    try {
      const [ports, ok] = await Promise.all([navigator.requestMIDIAccess({ sysex: false }), enable()]);
      if (generation !== turn) return;
      if (!ok || document.hidden) return close();
      access = ports;
      access.onstatechange = refresh;
      refresh();
    } catch {
      if (turn !== generation) return;
      close();
      notify('MIDI access was unavailable. You can still use the keyboard or touch.');
    }
  };
  return close;
}

export function bindHold(button, start, stop) {
  const end = e => stop('pointer-' + e.pointerId);
  button.onpointerdown = e => {
    if (e.button !== 0) return;
    e.preventDefault();
    button.setPointerCapture(e.pointerId);
    start('pointer-' + e.pointerId);
  };
  button.onpointerup = button.onlostpointercapture = button.onpointercancel = end;
  button.oncontextmenu = e => e.preventDefault();
  button.onkeydown = e => {
    if (['Space', 'Enter'].includes(e.code)) {
      e.preventDefault();
      if (!e.repeat) start('focus-' + e.code);
    }
  };
  button.onkeyup = e => { if (['Space', 'Enter'].includes(e.code)) stop('focus-' + e.code); };
  button.onblur = () => { stop('focus-Space'); stop('focus-Enter'); };
}

const shortcuts = ['A','W','S','E','D','F','T','G','Y','H','U','J','K','O','L','P',';',"'"];
const codes = shortcuts.map(s => s === ';' ? 'Semicolon' : s === "'" ? 'Quote' : 'Key' + s);
const names = ['C','C♯','D','D♯','E','F','F♯','G','G♯','A','A♯','B'];
export const pitchName = n => names[n % 12] + (Math.floor(n / 12) - 1);

export function piano({ press, release, playPad, panic, editing }) {
  const keys = [], container = el('keyboard');
  let base = 48;
  let whites = 0;
  for (let i = 0; i <= 24; i++) {
    const button = document.createElement('button');
    const black = names[i % 12].length === 2;
    button.className = 'key ' + (black ? 'black' : 'white');
    button.textContent = shortcuts[i] ?? '';
    if (black) {
      button.style.left = whites / 15 * 100 + '%';
      button.style.width = '4.3%';
    } else whites++;
    if (i % 12 === 0) button.append(document.createElement('em'));
    bindHold(button, id => press('touch', id, [base + i]), id => release('touch', id));
    keys.push(button);
    container.append(button);
  }
  window.addEventListener('keydown', e => {
    if (e.code === 'Escape') {
      panic();
      return;
    }
    if (e.repeat || e.defaultPrevented || e.altKey || e.metaKey || e.ctrlKey ||
        editing() || e.target.matches('input,select,textarea,[contenteditable=true]')) return;
    const n = codes.indexOf(e.code);
    if (n >= 0) press('keyboard', e.code, [base + n]);
    else if (/^Digit[1-9]$/.test(e.code)) playPad(+e.code.slice(-1) - 1, 'keyboard', e.code);
    else return;
    e.preventDefault();
  });
  window.addEventListener('keyup', e => release('keyboard', e.code));
  return {
    setBase(note) {
      base = note;
      keys.forEach((key, i) => {
        const pitch = pitchName(base + i);
        key.setAttribute('aria-label', pitch);
        if (key.lastElementChild) key.lastElementChild.textContent = pitch;
      });
    },
    show(notes) {
      keys.forEach((key, i) => key.classList.toggle('active', notes.includes(base + i)));
    },
  };
}
