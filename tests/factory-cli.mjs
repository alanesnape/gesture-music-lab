import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { templates } from "../assets/lab/catalog.js";

const cli = fileURLToPath(new URL("../tools/validate-templates.mjs", import.meta.url));
const [remember, blue] = templates;
function run(args = [], input) {
  const { status, stdout, stderr } = spawnSync(process.execPath, [cli, ...args], { input, encoding: "utf8" });
  assert.equal(stderr, "");
  const report = JSON.parse(stdout);
  assert.equal(report.ok, status === 0);
  return { status, ...report };
}
const validate = (batch, ...options) => run([...options, "-"], JSON.stringify(batch));
const codes = result => result.errors.map(e => e.code);

test("catalog compiles offline and flags unresolved source rights only in release mode", () => {
  const built = run();
  assert.equal(built.status, 0);
  assert.equal(built.count, templates.length);
  assert.equal(built.templates.reduce((n, t) => n + t.steps, 0),
    templates.reduce((n, t) => n + t.phrases.flat().length, 0));
  assert.deepEqual(built.review.map(item => item.id), [remember.id]);
  const release = run(["--release"]);
  assert.equal(release.status, 1);
  assert.deepEqual(codes(release), ["review-required"]);
  assert.equal(release.errors[0].id, remember.id);
});

test("file and stdin accept exact current snapshots, invalid inputs return JSON and code 2", () => {
  const temp = mkdtempSync(join(tmpdir(), "gesture-catalog-"));
  try {
    const path = join(temp, "templates.json");
    writeFileSync(path, JSON.stringify(templates));
    assert.equal(run([path]).status, 0);
    assert.equal(validate(templates).status, 0);
    assert.equal(run([join(temp, "absent.json")]).status, 2);
    for (const input of ["", "{", "{}", "[]"]) assert.equal(run(["-"], input).status, 2);
  } finally {
    rmSync(temp, { recursive: true, force: true });
  }
});

test("edits require a new revision and preserve source identity", () => {
  assert.ok(codes(validate([{ ...blue, title: "A revision" }])).includes("stale-revision"));
  assert.ok(codes(validate([{ ...blue, version: 2, materialId: "other" }])).includes("source-reassignment"));
  const patch = [{ ...blue, version: 2, title: "A revision" }];
  assert.equal(validate(patch).status, 0);
  assert.ok(codes(validate(patch, "--release")).includes("review-required"));
  assert.ok(codes(validate([blue, blue])).includes("duplicate-id"));
});

test("rejects rebranding, shifting the key, time scaling and respelling the same performance", () => {
  const clone = { ...blue, id: "new-blue", title: "Another title", tone: "cello", bpm: 100 };
  assert.ok(codes(validate([clone])).includes("duplicate-music"));
  const shifted = { ...clone, mappingKey: "Eb", phrases: [["D#", "Bb", "Ab", "Fm", "G#", "Eb"]],
    beats: [[8, 4, 4, 6, 2, 8]] };
  assert.ok(codes(validate([shifted])).includes("duplicate-music"));
});

test("one material can have three musically distinct arrangements including the original", () => {
  const variants = ["Dm", "Dmaj7", "D7"].map((chord, i) => ({
    ...blue, id: "variant-" + i, phrases: [[chord, "A", "G"], blue.phrases[1]],
  }));
  assert.equal(validate(variants.slice(0, 2)).status, 0);
  assert.ok(codes(validate(variants)).includes("material-limit"));
  assert.ok(codes(validate([{ ...variants[0], source: "Different attribution" }])).includes("source-conflict"));
});

test("rejects unsupported poses, note overrides, invented timing, bad metadata and unmapped roots", () => {
  const cases = [
    [{ version: -1 }, "revision"], [{ source: "" }, "provenance"], [{ style: "  " }, "metadata"],
    [{ tone: "piano" }, "timbre"], [{ timing: "automatic" }, "timing"], [{ notes: [440] }, "unknown-field"],
    [{ poses: [[]] }, "unknown-field"], [{ mappingKey: "D" }, "unplayable"], [{ beats: [[-1]] }, "unplayable"],
    [{ timing: "authored" }, "timing"],
  ];
  const report = validate(cases.map(([patch], i) => ({ ...remember, id: "bad-" + i, ...patch })));
  assert.equal(report.status, 1);
  cases.forEach(([, code], i) => assert.ok(report.errors.some(err => err.index === i && err.code === code)));
  assert.equal(validate([null, [], 123]).status, 1);
});
