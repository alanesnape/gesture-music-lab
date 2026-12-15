// Offline admission checks. Input is data only. Never execute an imported
// module, accept supplied gestures, infer a timeline or call an external model.
import { readFileSync } from "node:fs";
import { isDeepStrictEqual } from "node:util";
import { templates } from "../assets/lab/catalog.js";
import { arrange, chordName } from "../assets/lab/arrange.js";
import { chordNotes, horns, readPose, TONE_PRESETS } from "../assets/music.js";

const allowed = new Set([
  "id", "materialId", "version", "title", "style", "tone", "difficulty", "source", "sourceKind",
  "description", "mappingKey", "timing", "bpm", "phrases", "beats",
]);
const kinds = ["original", "creator-supplied", "public-domain", "licensed"];
const slug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const text = (s, max = 500) => typeof s === "string" && !!s.trim() && s.length <= max && !/[<>\x00-\x1f]/.test(s);
const validId = id => text(id, 80) && slug.test(id);

function metadata(t, fail) {
  if (Object.keys(t).some(k => !allowed.has(k))) fail("unknown-field", "Only catalog fields are accepted. Poses and notes are derived.");
  if (!validId(t.id) || !validId(t.materialId)) fail("identity", "Provide lowercase template and material IDs.");
  if (!Number.isSafeInteger(t.version) || t.version < 1) fail("revision", "Expected a positive integer revision.");
  if (!text(t.source) || !kinds.includes(t.sourceKind)) fail("provenance", "Provide a source credit and supported source kind.");
  if (!text(t.title, 120) || !text(t.description) || !text(t.style, 64) ||
      !["Easy", "Intermediate", "Advanced"].includes(t.difficulty)) fail("metadata", "Check title, description, style and difficulty.");
  if (typeof t.tone !== "string" || !Object.hasOwn(TONE_PRESETS, t.tone)) fail("timbre", "Unknown instrument preset.");
  if (t.timing !== "preview" && !(t.timing === "authored" && t.sourceKind === "original")) {
    fail("timing", "Only an original study can supply an authored beat grid. Otherwise use preview.");
  }
}

const intervals = { "": [0, 7, 12, 16], m: [0, 7, 12, 15], maj7: [0, 4, 7, 11],
  m7: [0, 3, 7, 10], "7": [0, 4, 7, 10], dim7: [0, 3, 6, 9] };

function decode(symbol) {
  const [, letter, accidental, suffix = ""] = /^([A-Ga-g])([#b♯♭]?)(.*)$/.exec(symbol.trim());
  const root = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[letter.toUpperCase()];
  return { pc: (root + (/[♯#]/.test(accidental) ? 1 : /[♭b]/.test(accidental) ? -1 : 0) + 12) % 12, suffix };
}

// Give the legacy decoder the idealized positions indicated by the template.
// This checks decoder semantics only, not real-camera tracking confidence.
function hand(fingers, mirroredThumb, minor = false) {
  const points = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5 }));
  if (minor) points[0].x -= 0.1;
  points[4].x += (fingers.includes("thumb") ? 0.1 : -0.1) * mirroredThumb;
  ["index", "middle", "ring", "little"].forEach((name, i) => {
    points[8 + i * 4].y = fingers.includes(name) ? 0.2 : 0.7;
  });
  return points;
}

function inspect(t) {
  const score = arrange(t);
  const chords = t.phrases.flat().map(decode);
  const shape = score.steps.map((s, i) => {
    const left = hand(s.leftFingers, -1, !s.major), right = hand(s.rightFingers, 1);
    const pose = readPose(left, right);
    if (horns(right) || !isDeepStrictEqual(pose, s.pose) || chordName(pose, score.mappingKey) !== s.chord) {
      throw new Error(`Step ${i + 1} has inconsistent hand cues.`);
    }
    const { pc, suffix } = chords[i];
    const midi = s.notes.map(f => 69 + 12 * Math.log2(f / 440));
    const root = Math.round(midi[0]);
    if (root % 12 !== pc || !isDeepStrictEqual(decode(s.chord), chords[i]) ||
        !isDeepStrictEqual(chordNotes(pose, score.tonicHz), s.notes) || midi.length !== 4 ||
        midi.some((n, j) => !Number.isFinite(n) || Math.abs(n - root - intervals[suffix][j]) > 1e-6)) {
      throw new Error(`Step ${i + 1} does not sound the requested chord.`);
    }
    if (s.durationMs <= 100) throw new Error(`Step ${i + 1} does not allow the 100 ms gesture hold.`);
    // Equivalent spellings, key changes, phrase boundaries, tempo, instrument
    // changes and uniform duration scaling cannot manufacture a new version.
    return [(pc - chords[0].pc + 12) % 12, suffix, Math.round(s.beats / score.steps[0].beats * 1e6)];
  });
  return { key: JSON.stringify(shape), steps: shape.length };
}

function check(batch, external, release) {
  const errors = [], review = [], summaries = [];
  const seen = new Set(), materials = new Map(), shapes = new Map();
  const current = new Map(templates.map(t => [t.id, t]));
  // Compare the final merged catalog. A valid higher revision replaces exactly
  // one previous revision. New IDs must still compete with existing entries.
  const candidates = external ? new Set(batch.map(t => t?.id)) : new Set();
  const baseline = external ? templates.filter(t => !candidates.has(t.id)) : [];
  for (const [index, t] of [...baseline, ...batch].entries()) {
    const candidate = index - baseline.length;
    const id = validId(t?.id) ? t.id : null;
    const fail = (code, message) => errors.push({ index: candidate, id, code, message });
    if (!t || typeof t !== "object" || Array.isArray(t)) {
      fail("record", "Every template must be an object.");
      continue;
    }
    const before = errors.length;
    metadata(t, fail);
    if (seen.has(id)) fail("duplicate-id", "Only one active revision per template ID is allowed.");
    seen.add(id);
    const previous = current.get(t.id);
    const changed = external && !isDeepStrictEqual(t, previous);
    if (changed && previous) {
      if (t.version <= previous.version) fail("stale-revision", "Edited templates require a newer revision.");
      if (t.materialId !== previous.materialId || t.sourceKind !== previous.sourceKind) {
        fail("source-reassignment", "A revision cannot change its source identity.");
      }
    }
    if (errors.length !== before) continue;
    const group = materials.get(t.materialId) || { count: 0, kind: t.sourceKind, credit: t.source };
    if (++group.count > 3) fail("material-limit", "At most three active arrangements per source material.");
    if (group.kind !== t.sourceKind || group.credit !== t.source) fail("source-conflict", "Source credits must agree within a material.");
    materials.set(t.materialId, group);
    try {
      const { key, steps } = inspect(t);
      if (shapes.has(key)) fail("duplicate-music", `Matches ${shapes.get(key)} after key and rhythm normalization.`);
      else shapes.set(key, id);
      if (candidate >= 0) {
        summaries.push({ id, materialId: t.materialId, version: t.version, timing: t.timing, steps });
        if (changed || t.sourceKind !== "original") {
          const reason = changed ? "External candidate requires source, timing and performance review." : "Confirm music rights before release.";
          review.push({ id, reason });
          if (release) fail("review-required", reason);
        }
      }
    } catch (error) {
      fail("unplayable", error.message);
    }
  }
  return { ok: !errors.length, mode: release ? "release" : "development", input: external ? "external" : "catalog",
    count: batch.length, materials: new Set(summaries.map(t => t.materialId)).size, templates: summaries, review, errors };
}

function main(args) {
  const release = args.includes("--release");
  const paths = args.filter(arg => arg !== "--release");
  if (paths.length > 1 || paths[0]?.startsWith("--")) throw new Error("Usage: node tools/validate-templates.mjs [--release] [catalog.json|-]");
  const external = paths.length === 1;
  const batch = external ? JSON.parse(readFileSync(paths[0] === "-" ? 0 : paths[0], "utf8")) : templates;
  if (!Array.isArray(batch) || !batch.length) throw new Error("Expected a nonempty JSON array of templates.");
  return check(batch, external, release);
}

try {
  const report = main(process.argv.slice(2));
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exitCode = 1;
} catch (error) {
  const message = error instanceof SyntaxError ? "Invalid JSON." : error.message;
  console.log(JSON.stringify({ ok: false, errors: [{ code: "input", message }] }));
  process.exitCode = 2;
}
