import { arrange } from "./arrange.js";
import { initial, tones } from "./library.js";
import { speeds } from "./preferences.js";

const historyLimit = 24;
const kinds = ["draft", "project", "remix", "version"];
const guides = ["guided", "assisted", "free"];
// Legacy themes remain valid on disk. Apply the current display only to
// working copies so opening a saved arrangement never rewrites the source.
const storedThemes = ["starfield", "camera"];
const copyProject = p => ({ ...structuredClone(p), theme:"camera" });
const validId = value => typeof value === "string" && /^[a-zA-Z0-9_:-]{1,128}$/.test(value);

// A snapshot owns its score, including custom beat lengths and author credits.
export function makeProject(song, settings = initial(song), extras = {}) {
  const uid = extras.uid || crypto.randomUUID();
  return {
    uid, song: structuredClone(song), settings: { ...settings },
    name: extras.name?.trim() || song.title, kind: extras.kind ?? "draft",
    rootId: extras.rootId || uid, ...(extras.parentId && { parentId: extras.parentId }),
    guide: extras.guide ?? "guided", theme: "camera",
    savedAt: extras.savedAt ?? Date.now()
  };
}

function valid(project) {
  try {
    const { uid, song, settings, name, kind, rootId, parentId, guide, theme, savedAt } = project;
    if (!validId(uid) || !validId(song.id) || (rootId != null && !validId(rootId)) ||
        (parentId != null && !validId(parentId)) || typeof song.title !== "string" ||
        typeof name !== "string" || !name.trim() || name.length > 100 ||
        !kinds.includes(kind) || !guides.includes(guide) || !storedThemes.includes(theme) ||
        !Number.isFinite(savedAt) || !Object.hasOwn(tones, settings.tone) ||
        !speeds.includes(settings.rate)) return false;
    arrange(song, settings);
    return true;
  } catch { return false; }
}

// V1 is also the cloud payload. Keep richer local scores out of its normalizer.
export function createProjects({ key, notify = () => {} }) {
  const storage = key + ".projects.v2";
  let cached, previous;
  function read() {
    const raw = localStorage.getItem(storage);
    if (cached && previous === raw) return cached;
    const data = raw === null ? { version: 2, projects: [], opened: [], played: [] } : JSON.parse(raw);
    if (data?.version !== 2 || ![data.projects, data.opened, data.played].every(Array.isArray)) {
      throw new Error("Unknown project format");
    }
    previous = raw;
    cached = data;
    return data;
  }

  function snapshots(group, uid) {
    try {
      const rows = read()[group];
      if (uid !== undefined) {
        const item = rows.find(p => p?.uid === uid);
        return valid(item) ? copyProject(item) : null;
      }
      return rows.filter(valid).map(copyProject);
    } catch {
      notify("Couldn’t read local projects. Existing data has been left intact.");
      return uid === undefined ? [] : null;
    }
  }

  function update(change) {
    try {
      // Recheck the account's latest data before writing. Never mutate the
      // cached arrays or fall back to an empty store after a read failure.
      const next = { ...read() };
      const result = change(next);
      const raw = JSON.stringify(next);
      localStorage.setItem(storage, raw);
      previous = raw;
      cached = next;
      return structuredClone(result);
    } catch {
      notify("Couldn’t save these changes. Check your browser’s local storage.");
      return null;
    }
  }

  function store(group, project, timestamp) {
    if (!valid(project)) {
      notify("Check the arrangement and project name before saving.");
      return null;
    }
    return update(data => {
      const item = { ...copyProject(project), [timestamp]: Date.now() };
      data[group] = [item, ...data[group].filter(p => p?.uid !== item.uid)];
      if (group !== "projects") data[group] = data[group].slice(0, historyLimit);
      return item;
    });
  }
  const put = project => store("projects", project, "savedAt");
  return {
    list: () => snapshots("projects"),
    get: uid => uid ? snapshots("projects", uid) : null,
    put,
    remove: uid => validId(uid) && update(data => {
      for (const group of ["projects", "opened", "played"]) {
        data[group] = data[group].filter(p => p?.uid !== uid);
      }
      return true;
    }) === true,
    duplicate: project => put(makeProject(project.song, project.settings, {
      name: project.name.slice(0, 93) + " (copy)", kind: "project",
      parentId: project.uid, guide: project.guide
    })),
    markOpened: project => store("opened", project, "openedAt"),
    markPlayed: project => store("played", project, "playedAt"),
    opened: () => snapshots("opened"),
    played: () => snapshots("played")
  };
}
