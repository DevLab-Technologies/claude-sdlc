/*
 * Behaviour tests for templates/build-floor.mjs.
 *
 * build-floor.mjs runs its CLI at import time, so these tests drive it the way
 * /sdlc-visualize does — as a subprocess over a real `.sdlc/` workspace — and
 * assert on the JSON it prints. That keeps them valid when the file is later
 * split into modules: they pin what it does, not how it is arranged.
 *
 *   node --test tests/
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SCRIPT = path.resolve(HERE, "..", "plugins", "sdlc-pipeline", "templates", "build-floor.mjs");

const GATES = ["intake", "research", "product", "design", "figma-design", "ux-audit",
  "architecture", "test-plan", "implementation", "review", "qa", "ui-qa", "release"];

/* ---------- helpers ---------- */

let tmpRoots = [];
test.after(() => { for (const d of tmpRoots) fs.rmSync(d, { recursive: true, force: true }); });

const T0 = Date.parse("2026-08-10T10:00:00Z");
const at = (sec) => new Date(T0 + sec * 1000).toISOString().replace(".000Z", "Z");

const start = (sec, agent, phase, extra = {}) =>
  ({ ts: at(sec), cycle: 1, agent, event: "phase_start", phase, ...extra });
const done = (sec, agent, phase, extra = {}) =>
  ({ ts: at(sec), cycle: 1, agent, event: "run_complete", phase, summary: "ok", ...extra });

/** Build a throwaway project with one feature whose log is `events`. */
function workspace(events, { state = {}, bus = {}, rawLog } = {}) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "sdlc-floor-"));
  tmpRoots.push(root);
  const dir = path.join(root, ".sdlc", "features", "demo");
  fs.mkdirSync(path.join(dir, "history"), { recursive: true });
  fs.mkdirSync(path.join(dir, "issues"), { recursive: true });
  fs.writeFileSync(path.join(dir, "state.json"), JSON.stringify({
    slug: "demo", title: "Demo", created: "2026-08-10", phase: "01-research", cycle: 1,
    track: "standard", budget: { cycles: 3, tokens: null }, spend: { cycles: 0, tokens: 0 },
    status: "in_progress", gates: Object.fromEntries(GATES.map((g) => [g, "pending"])),
    issues: { blocker: 0, major: 0 }, advisories: { minor: 0, nit: 0 }, design_version: null,
    open_questions: 0, adrs: [], blocked_on: null, ...state,
  }));
  fs.writeFileSync(path.join(dir, "history", "events.jsonl"),
    rawLog ?? events.map((e) => JSON.stringify(e)).join("\n") + "\n");
  if (Object.keys(bus).length) {
    fs.mkdirSync(path.join(dir, "bus"), { recursive: true });
    for (const [name, text] of Object.entries(bus)) fs.writeFileSync(path.join(dir, "bus", name), text);
  }
  return root;
}

function run(args) {
  return spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8", timeout: 30000 });
}

function build(root, extra = []) {
  const r = run(["--root", root, "--feature", "demo", "--json", ...extra]);
  assert.equal(r.status, 0, `build-floor exited ${r.status}: ${r.stderr}`);
  return JSON.parse(r.stdout);
}

const desk = (state, id) => state.roster.find((d) => d.desk === id);
const gapText = (state) => state.gaps.join("\n");

/* ---------- pairing ---------- */

test("a start paired with a complete is a finished desk with its real duration", () => {
  const s = build(workspace([
    start(0, "sdlc-intake", "00-intake"),
    done(60, "sdlc-intake", "00-intake", { duration_ms: 60000 }),
    { ts: at(61), cycle: 1, agent: "orchestrator", event: "gate_passed", phase: "00-intake", verdict: "passed" },
  ]));
  const d = desk(s, "sdlc-intake");
  assert.equal(d.status, "done");
  assert.equal(d.runs, 1);
  assert.equal(d.totalMs, 60000);
  assert.equal(s.gateStatus.intake, "passed");
});

test("an unpaired phase_start is shown as working and disclosed, never as done", () => {
  const s = build(workspace([start(0, "sdlc-researcher-findings", "01-research")]));
  const d = desk(s, "sdlc-researcher-findings");
  assert.notEqual(d.status, "done");
  assert.match(gapText(s), /phase_start with no run_complete/);
});

/* ---------- concurrency ---------- */

test("parallel lenses: wall-clock is the span, sum-time is the total — never conflated", () => {
  // Three research lenses start together; each takes 90s; they overlap fully.
  const lenses = ["sdlc-researcher-findings", "sdlc-researcher-prior-art", "sdlc-researcher-constraints"];
  const events = [
    ...lenses.map((a, i) => start(i, a, "01-research")),
    ...lenses.map((a, i) => done(90 + i, a, "01-research", { duration_ms: 90000 })),
  ];
  const s = build(workspace(events));
  assert.equal(s.sumAgentMs, 270000, "sum-time adds the three runs");
  assert.ok(s.wallClockMs < 100000, `wall-clock should be ~92s, got ${s.wallClockMs}`);
  assert.ok(s.wallClockMs < s.sumAgentMs);
});

/* ---------- cost ---------- */

test("run_usage tokens attach to the right desk; a run without usage reads as not reported", () => {
  const s = build(workspace([
    start(0, "sdlc-intake", "00-intake"),
    done(10, "sdlc-intake", "00-intake"),
    { ts: at(11), cycle: 1, agent: "sdlc-intake", event: "run_usage", phase: "00-intake", tokens: 1234, model: "sonnet" },
    start(20, "sdlc-researcher-findings", "01-research"),
    done(30, "sdlc-researcher-findings", "01-research"),
  ]));
  assert.equal(desk(s, "sdlc-intake").tokens, 1234);
  assert.equal(desk(s, "sdlc-researcher-findings").tokens, null, "no run_usage line means not reported, not zero");
  assert.match(gapText(s), /carry no token usage/);
});

/* ---------- hostile and damaged input ---------- */

test("an agent id that is an Object.prototype key is reported as unmapped, never resolved to a gate", () => {
  const s = build(workspace([
    start(0, "constructor", "00-intake"),
    done(5, "constructor", "00-intake"),
    start(6, "valueOf", "99-nowhere"),
    done(7, "valueOf", "99-nowhere"),
    // The hazard is the gate outcome: with a plain-object lookup, "valueOf"
    // resolves to an inherited function, which is truthy and lands in
    // gateStatus as a key nothing can read — taking the real verdict with it.
    { ts: at(8), cycle: 1, agent: "valueOf", event: "gate_passed", phase: "99-nowhere", verdict: "passed" },
    { ts: at(9), cycle: 1, agent: "constructor", event: "gate_failed", phase: "99-nowhere", verdict: "failed" },
  ]));
  for (const k of Object.keys(s.gateStatus)) {
    assert.ok(GATES.includes(k), `gateStatus grew a key no gate rail can read: ${k}`);
  }
  // ...and the verdicts must be reported as unmapped, not silently swallowed.
  for (const id of ["valueOf", "constructor"]) {
    assert.ok(s.gaps.some((g) => g.includes(`'${id}'`) && g.includes("maps to no gate")),
      `the ${id} gate verdict was not reported as unmapped`);
  }
});

test("a corrupt line in the log is reported as a gap and does not stop the build", () => {
  const good = JSON.stringify(start(0, "sdlc-intake", "00-intake"));
  const s = build(workspace([], { rawLog: `${good}\n{not json at all\n${JSON.stringify(done(5, "sdlc-intake", "00-intake"))}\n` }));
  assert.equal(desk(s, "sdlc-intake").status, "done", "the good lines on either side still count");
  assert.ok(s.gaps.length > 0, "the unreadable line must be disclosed");
});

test("an empty log builds an empty floor instead of failing", () => {
  const s = build(workspace([]));
  assert.equal(s.slug, "demo");
  assert.ok(Array.isArray(s.roster));
});

/* ---------- waiting on someone ---------- */

test("a blocking bus question marks the pipeline as waiting", () => {
  const s = build(workspace([start(0, "sdlc-architect", "05-architecture")], {
    bus: {
      "0001-sdlc-architect-to-sdlc-product-owner.md":
        "---\nseq: 1\nfrom: sdlc-architect\nto: sdlc-product-owner\nstatus: open\nblocking: true\n---\n" +
        "## Question\nWhich region?\n## Why I need it\nData residency.\n## My default if unanswered\nEU\n",
    },
  }));
  assert.equal(s.waiting.waiting, true);
});

/* ---------- command line ---------- */

test("an unknown feature is a clean failure", () => {
  const root = workspace([]);
  const r = run(["--root", root, "--feature", "nope", "--json"]);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /no feature 'nope'/);
});

test("--port rejects values listen() would throw on", () => {
  for (const bad of ["abc", "-1", "70000", "1.5"]) {
    const r = run(["--serve", "--port", bad]);
    assert.notEqual(r.status, 0, `--port ${bad} should fail`);
    assert.match(r.stderr, /--port needs an integer/);
  }
});

test("--host needs a value", () => {
  const r = run(["--serve", "--host"]);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /--host needs an address/);
});

/**
 * Start --serve on an OS-assigned port (--port 0) and read the port it actually
 * bound from its own announcement, so parallel test files can never collide.
 */
async function serveOnFreePort(root, extra = []) {
  const { spawn } = await import("node:child_process");
  const child = spawn(process.execPath, [SCRIPT, "--root", root, "--serve", "--port", "0", ...extra]);
  let out = "";
  child.stdout.on("data", (b) => { out += b; });
  for (let i = 0; i < 100 && !/floor: http:\/\/localhost:\d+/.test(out); i++) {
    await new Promise((r) => setTimeout(r, 50));
  }
  const m = /floor: http:\/\/localhost:(\d+)/.exec(out);
  if (!m) { child.kill(); assert.fail(`server did not announce itself: ${out}`); }
  return { child, port: Number(m[1]), output: () => out };
}

const oneFeature = () => workspace([start(0, "sdlc-intake", "00-intake"), done(5, "sdlc-intake", "00-intake")]);

test("--serve listens on loopback by default, with no network warning", async () => {
  const { child, port, output } = await serveOnFreePort(oneFeature());
  try {
    assert.doesNotMatch(output(), /anyone who can reach/);
    const res = await fetch(`http://127.0.0.1:${port}/home.json`);
    assert.equal(res.status, 200);
    const home = await res.json();
    assert.ok(home.features.some((f) => f.slug === "demo"));
  } finally {
    child.kill();
  }
});

test("--host 0.0.0.0 is accepted and says plainly that the floor has no login", async () => {
  const { child, port, output } = await serveOnFreePort(oneFeature(), ["--host", "0.0.0.0"]);
  try {
    assert.match(output(), /note:\s+listening on 0\.0\.0\.0.*no login/);
    const res = await fetch(`http://127.0.0.1:${port}/home.json`);
    assert.equal(res.status, 200);
  } finally {
    child.kill();
  }
});
