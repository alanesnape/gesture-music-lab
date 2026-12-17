// Metadata, large finalized files and in-flight chunks live in separate stores.
// Listing the studio never reads entire recordings into memory. A finalization
// replaces its chunk journal atomically, so a failed write can still be retried.
const metaStore = "takes", fileStore = "files", journal = "chunks";
const all = [metaStore, fileStore, journal];
const invalid = () => new Error("This recording is no longer available.");
const chunksOf = id => IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]);
const request = r => new Promise((resolve, reject) => {
  r.onsuccess = () => resolve(r.result);
  r.onerror = () => reject(r.error);
});
const positive = n => Number.isFinite(n) && n > 0;
const conflict = () => {throw Object.assign(new Error("This Studio changed. Try again."),{code:"conflict"});};

// A missing metadata row alone is not proof that this recording ID is free.
async function checkUnused(get,id) {
  const [file,chunk]=await Promise.all([
    request(get(fileStore).getKey(id)),request(get(journal).getKey(chunksOf(id)))
  ]);
  if (file!==undefined || chunk!==undefined) conflict();
}

const stores = new Map();
export function mediaFor(owner="") {
  if (owner && !/^[0-9a-f-]{36}$/.test(owner)) throw invalid();
  if (!stores.has(owner)) stores.set(owner, makeStore("gesture-music-lab.media"+(owner ? "."+owner : "")));
  return stores.get(owner);
}
let active = mediaFor();
export function selectMediaOwner(owner) { active=mediaFor(owner); }
export const createDraft = (...args) => active.createDraft(...args);
export const appendChunk = (...args) => active.appendChunk(...args);
export const finishDraft = (...args) => active.finishDraft(...args);
export const listTakes = (...args) => active.listTakes(...args);
export const getTake = (...args) => active.getTake(...args);
export const updateTake = (...args) => active.updateTake(...args);
export const deleteTake = (...args) => active.deleteTake(...args);

function makeStore(dbName) {
  let connection;
  function open() {
    if (!connection) {
      connection = new Promise((resolve, reject) => {
        const req = indexedDB.open(dbName, 1);
        req.onupgradeneeded = () => {
          for (const name of all) req.result.createObjectStore(name);
        };
        req.onsuccess = () => {
          const db = req.result;
          db.onversionchange = () => { db.close(); connection = null; };
          db.onclose = () => { connection = null; };
          resolve(db);
        };
        req.onerror = () => reject(req.error);
      }).catch(error => { connection = null; throw error; });
    }
    return connection;
  }

  async function transact(stores, access, callback) {
    const db = await open();
    const tx = db.transaction(stores, access);
    const done = new Promise((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error || new Error("Storage interrupted."));
    });
    // Observe transaction failure even if an individual request rejects earlier.
    const get = name => tx.objectStore(name);
    try {
      const result = await callback(get);
      await done;
      if (access === "readwrite" && stores.includes(fileStore)) {
        if (active === api) window.dispatchEvent(new Event("gesturelab:takes"));
      }
      return result;
    } catch (error) {
      try { tx.abort(); } catch { /* already aborted */ }
      await done.catch(() => {});
      throw error;
    }
  }

  function createDraft({id = crypto.randomUUID(), title, mode, aspect, createdAt, session}) {
    if (typeof id !== "string" || !/^[a-z0-9_-]+$/i.test(id)) throw invalid();
    const row = {
      id, title: String(title || "Untitled").trim().slice(0, 100) || "Untitled",
      mode, aspect, createdAt: positive(createdAt) ? createdAt : Date.now(), session,
      status: "draft", bytes: 0, parts: 0, complete: false, durationMs: 0
    };
    return transact(all, "readwrite", async get => {
      await checkUnused(get,id);
      await request(get(metaStore).add(row, id));
      return id;
    });
  }

  function appendChunk(id, blob, elapsedMs) {
    if (!blob?.size) return Promise.resolve(id);
    return transact([metaStore, journal], "readwrite", async get => {
      const row = await request(get(metaStore).get(id));
      if (!row) throw invalid();
      if (row.complete) return id;
      get(journal).add(blob, [id, row.parts++]);
      row.bytes += blob.size;
      row.mime ||= blob.type;
      if (positive(elapsedMs)) row.durationMs = Math.max(row.durationMs, elapsedMs);
      get(metaStore).put(row, id);
      return id;
    });
  }

  function finishDraft(id, {blob, mime, mimeType, durationMs, interrupted, silent}) {
    if (!(blob instanceof Blob) || !blob.size) return Promise.reject(new Error("No media was captured."));
    return transact(all, "readwrite", async get => {
      const row = await request(get(metaStore).get(id));
      if (!row || row.complete) throw invalid();
      row.mime = mime || mimeType || blob.type || row.mime;
      if (positive(durationMs)) row.durationMs = durationMs;
      row.interrupted = !!interrupted;
      row.silent = !!silent;
      row.bytes = blob.size;
      row.complete = true;
      row.parts = 0;
      // Finalized bytes are immutable, even if metadata for an older file is missing.
      get(fileStore).add(blob, id);
      get(metaStore).put(row, id);
      get(journal).delete(chunksOf(id));
      return id;
    });
  }

  function listTakes() {
    return transact([metaStore], "readonly", async get => {
      const rows = await request(get(metaStore).getAll());
      return rows.filter(r => r.bytes > 0).sort((a, b) => b.createdAt - a.createdAt);
    });
  }

  function getTake(id) {
    return transact(all, "readonly", async get => {
      const row = await request(get(metaStore).get(id));
      if (!row) return;
      let blob;
      if (row.complete) blob = await request(get(fileStore).get(id));
      else {
        const parts = await request(get(journal).getAll(chunksOf(id)));
        blob = new Blob(parts, { type:row.mime || parts[0]?.type || "" });
        row.interrupted = true;
      }
      return { ...row, blob };
    });
  }

  function updateTake(id, {title, saved = false}) {
    return transact([metaStore], "readwrite", async get => {
      const row = await request(get(metaStore).get(id));
      if (!row) throw invalid();
      if (title?.trim()) row.title = title.trim().slice(0, 100);
      if (saved && row.bytes > 0) row.status = "saved";
      get(metaStore).put(row, id);
      return id;
    });
  }

  function deleteTake(id) {
    return transact(all, "readwrite", get => {
      get(metaStore).delete(id);
      get(fileStore).delete(id);
      get(journal).delete(chunksOf(id));
      return id;
    });
  }

  // One transaction for every media change in a sync. Never discard partial recordings
  // and abort if another tab changed a file while the cloud data was being fetched.
  function mergeTakes(rows,removeIds=[],expectedRows) {
    return transact(all,"readwrite",async get=>{
      const list = get(metaStore);
      const existing = await request(list.getAll());
      const current = existing.filter(t=>t.bytes>0).sort((a,b)=>b.createdAt-a.createdAt);
      const byId = new Map(existing.map(t=>[t.id,t]));
      if (expectedRows && JSON.stringify(current)!==JSON.stringify(expectedRows)) conflict();
      for (const id of removeIds) {
        if (byId.has(id) && !byId.get(id).complete) conflict();
        list.delete(id); get(fileStore).delete(id); get(journal).delete(chunksOf(id));
      }
      for (const entry of rows) {
        const {blob,...meta}=entry;
        if (!/^[a-z0-9-]{36}$/.test(meta.id) || !positive(meta.bytes)) throw invalid();
        const old=byId.get(meta.id);
        if (old && (!old.complete || blob || removeIds.includes(meta.id))) conflict();
        if (blob) {
          if (!(blob instanceof Blob) || blob.size!==meta.bytes) throw invalid();
          await checkUnused(get,meta.id);
          get(fileStore).add(blob,meta.id);
        } else if (!old || old.bytes!==meta.bytes) throw invalid();
        list.put({...meta,parts:0,complete:true},meta.id);
      }
    });
  }
  const api={createDraft,appendChunk,finishDraft,listTakes,getTake,updateTake,deleteTake,mergeTakes};
  return api;
}
