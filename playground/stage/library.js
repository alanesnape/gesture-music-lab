import { $, duration, text } from './display.js';
import { practiceTemplate, validateTemplate } from '../../src/engine/performance/index.js';

// Dedicated origin-local store. Never open the production site's databases.
// One transaction commits a copy of the blob and the corresponding event data.
function transaction(run, write = false) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('gml-independent-stage-v1', 1);
    open.onupgradeneeded = () => {
      const store = open.result.createObjectStore('takes', { keyPath: 'id' });
      store.createIndex('date', 'created');
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction('takes', write ? 'readwrite' : 'readonly');
        const request = run(tx.objectStore('takes'));
        tx.oncomplete = () => resolve(request.result);
        tx.onabort = () => reject(tx.error || Error('Could not save take'));
      } catch (error) { reject(error); }
      finally { db.close(); }
    };
  });
}

function download(data, filename) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function library({ notify, onTemplate, stopAudio }) {
  let current, url;
  const preview = $('preview');
  const session = new Map();
  function unload() {
    preview.pause();
    preview.removeAttribute('src');
    preview.load();
    if (url) URL.revokeObjectURL(url);
    url = null;
  }
  function show(take) {
    unload();
    current = take;
    session.set(take.id, take);
    $('review').hidden = false;
    $('arrangement').value = 'original';
    $('rate').value = '1';
    $('title').value = take.name;
    url = URL.createObjectURL(take.blob);
    preview.src = url;
    $('export').href = url;
    $('export').download = take.name + '.' + take.extension;
    const attacks = take.events.music.filter(e => e.type === 'noteOn').length;
    const hasMusic = attacks > 0;
    text('summary', [take.mode, take.aspect, duration(take.duration), attacks + ' notes',
      take.microphone ? 'with mic' : '', take.events.details ? 'detailed hands' : 'compact hands'].filter(Boolean).join(' · '));
    for (const id of ['template', 'use']) $(id).disabled = !hasMusic;
    $('review').scrollIntoView({ block: 'nearest' });
  }
  $('title').oninput = () => {
    $('export').download = ($('title').value.trim() || current.name) + '.' + current.extension;
  };
  $('save').onclick = async () => {
    const take = { ...current, name: $('title').value.trim() || current.name, saved: true };
    try {
      await transaction(store => store.put(take), true);
      if (current.id === take.id) current = take;
      session.set(take.id, take);
      notify('Saved to My takes on this browser.');
    } catch { notify('Storage unavailable or full. Export media and events before closing this page.'); }
  };
  $('library').onclick = async () => {
    const titles = $('titles');
    titles.replaceChildren();
    try {
      // Read only the listing. Blobs and gesture records are loaded on demand.
      const list = new Map();
      await transaction(store => {
        const cursor = store.index('date').openCursor(null, 'prev');
        cursor.onsuccess = () => {
          if (!cursor.result) return;
          const { id, name, duration, created, saved } = cursor.result.value;
          list.set(id, { id, name, duration, created, saved });
          cursor.result.continue();
        };
        return cursor;
      });
      for (const [id, entry] of list) if (!session.has(id)) session.set(id, entry);
    } catch { notify('Only this session is available. Local storage could not be opened.'); }
    for (const entry of [...session.values()].sort((a, b) => b.created - a.created)) {
      const button = document.createElement('button');
      button.textContent = entry.name + ' · ' + duration(entry.duration) + (entry.saved ? ' · Saved' : ' · Unsaved');
      button.onclick = async () => {
        try {
          const take = entry.blob ? entry : await transaction(store => store.get(entry.id));
          if (!take) throw Error();
          $('saved').close();
          stopAudio();
          show(take);
        } catch { notify('This take is unavailable.'); }
      };
      titles.append(button);
    }
    if (!titles.children.length) text('titles', 'No takes yet.');
    $('saved').showModal();
  };
  $('close').onclick = () => $('saved').close();
  $('dismiss').onclick = () => { stopAudio(); preview.pause(); $('review').hidden = true; };
  preview.onplay = stopAudio;
  $('json').onclick = () => download(current.events, current.name + '.events.json');
  function template(use) {
    try {
      const data = practiceTemplate(current.events);
      if (use) { preview.pause(); onTemplate(data); }
      else download(data, current.name + '.practice.json');
    } catch (error) { notify(error.message); }
  }
  $('use').onclick = () => template(true);
  $('template').onclick = () => template(false);
  $('import').onclick = () => $('file').click();
  $('file').onchange = async () => {
    try {
      const file = $('file').files[0];
      if (!file) return;
      if (file.size > 1_000_000) throw Error('Choose a template below 1 MB.');
      const template = validateTemplate(JSON.parse(await file.text()));
      onTemplate(template);
    } catch { notify('Choose a valid version 1 practice template under 1 MB.'); }
    finally { $('file').value = ''; }
  };
  return {
    get current() { return current; },
    add(media, events, aspect) {
      const created = Date.now();
      show({ ...media, events, aspect, created, id: crypto.randomUUID(),
        name: 'Take ' + new Date(created).toISOString().slice(0,19).replace('T', ' ').replaceAll(':','-') });
    },
    pause() { preview.pause(); },
    dispose() { unload(); session.clear(); current = null; },
  };
}
