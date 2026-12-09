/*
 * Tests for scripts/validate.mjs. The validator reads the tree it lives in, so
 * each case copies the parts it reads into a temp directory, breaks one thing,
 * and expects exactly that to be reported.
 *
 *   node --test
 */

import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const COPY = [".claude-plugin", "plugins", "docs", "scripts", "README.md", "LICENSE"];

const copies = [];
test.after(() => { for (const d of copies) fs.rmSync(d, { recursive: true, force: true }); });

function tree() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "sdlc-validate-"));
  copies.push(dir);
  for (const p of COPY) fs.cpSync(path.join(REPO, p), path.join(dir, p), { recursive: true });
  return dir;
}

function validate(dir) {
  const r = spawnSync(process.execPath, [path.join(dir, "scripts", "validate.mjs"), "--json"], { encoding: "utf8" });
  return { status: r.status, ...JSON.parse(r.stdout) };
}

function edit(dir, rel, fn) {
  const f = path.join(dir, rel);
  fs.writeFileSync(f, fn(fs.readFileSync(f, "utf8")));
}

const msgs = (r, check) => r.errors.filter((e) => e.check === check).map((e) => e.msg).join("\n");

test("the repository as committed passes", () => {
  const r = validate(tree());
  assert.equal(r.status, 0, JSON.stringify(r.errors, null, 2));
});

test("an agent whose frontmatter name does not match its file is reported", () => {
  const d = tree();
  edit(d, "plugins/sdlc-pipeline/agents/sdlc-intake.md", (s) => s.replace("name: sdlc-intake", "name: sdlc-intake-x"));
  assert.match(msgs(validate(d), "agents"), /sdlc-intake\.md.*does not match/);
});

test("an agent with no tools line is reported, but the recorded exemption is not", () => {
  const d = tree();
  edit(d, "plugins/sdlc-pipeline/agents/sdlc-intake.md", (s) => s.replace(/^tools:.*\r?\n/m, ""));
  const r = validate(d);
  assert.match(msgs(r, "agents"), /sdlc-intake\.md.*no "tools:"/);
  assert.doesNotMatch(msgs(r, "agents"), /figma-designer/);
});

test("a retired setting name creeping back into the docs is reported", () => {
  const d = tree();
  edit(d, "README.md", (s) => s + "\nTune `max_cycles` per feature.\n");
  assert.match(msgs(validate(d), "docs"), /max_cycles/);
});

test("a desk added to the floor builder but not drawn is reported", () => {
  const d = tree();
  edit(d, "plugins/sdlc-pipeline/templates/build-floor.mjs", (s) =>
    s.replace('"sdlc-intake",\n', '"sdlc-intake", "sdlc-intake-ghost",\n').replace('"sdlc-intake",\r\n', '"sdlc-intake", "sdlc-intake-ghost",\r\n'));
  assert.match(msgs(validate(d), "roster"), /sdlc-intake-ghost/);
});

test("a protocol section file the table never names is reported", () => {
  const d = tree();
  fs.writeFileSync(path.join(d, "plugins/sdlc-pipeline/skills/sdlc-protocol/sections/orphan.md"), "# orphan\n");
  assert.match(msgs(validate(d), "protocol"), /orphan\.md/);
});

test("a gitleaks command without --redact is reported", () => {
  const d = tree();
  edit(d, "plugins/sdlc-pipeline/commands/sdlc-init.md", (s) => s + "\nExample: `gitleaks detect --report-format sarif --report-path out.sarif`\n");
  assert.match(msgs(validate(d), "scanners"), /without --redact/);
});

test("the same gitleaks command with --redact is accepted", () => {
  const d = tree();
  edit(d, "plugins/sdlc-pipeline/commands/sdlc-init.md", (s) => s + "\nExample: `gitleaks detect --redact --report-format sarif --report-path out.sarif`\n");
  assert.equal(validate(d).status, 0);
});

const LEAD = "plugins/sdlc-pipeline/agents/sdlc-review-lead.md";

test("the lead no longer refusing a gitleaks command without --redact is reported", () => {
  const d = tree();
  edit(d, LEAD, (s) => s.replace(/command lacks --redact/g, "command is wrong"));
  assert.match(msgs(validate(d), "scanners"), /refuse a recorded gitleaks command/);
});

test("the lead no longer checking the scanner binary name is reported", () => {
  const d = tree();
  edit(d, LEAD, (s) => s.replace(/osv-scanner/g, "other-tool"));
  assert.match(msgs(validate(d), "scanners"), /first word against semgrep, gitleaks and osv-scanner/);
});

test("the lead running scanners with no security lens is reported", () => {
  const d = tree();
  edit(d, LEAD, (s) => s.replace(/no security lens/g, "no lens"));
  assert.match(msgs(validate(d), "scanners"), /security lens does not run/);
});

test("the lead running scanners at the implementation join is reported", () => {
  const d = tree();
  edit(d, LEAD, (s) => s.replace(/implementation join/g, "implementation step"));
  assert.match(msgs(validate(d), "scanners"), /implementation join/);
});

test("an agent with no desk, no gate and no NO_DESK entry is an error", () => {
  const d = tree();
  const src = path.join(d, "plugins/sdlc-pipeline/agents/sdlc-intake.md");
  fs.writeFileSync(path.join(d, "plugins/sdlc-pipeline/agents/sdlc-newbie.md"),
    fs.readFileSync(src, "utf8").replace(/sdlc-intake/g, "sdlc-newbie"));
  const r = validate(d);
  assert.equal(r.status, 1);
  assert.match(msgs(r, "roster"), /sdlc-newbie.*no desk and no gate mapping/);
});

test("dropping scanners from one of the three files that share the contract is reported", () => {
  const d = tree();
  edit(d, "plugins/sdlc-pipeline/agents/sdlc-review-security.md", (s) => s.replace(/scanner/gi, "tool"));
  assert.match(msgs(validate(d), "scanners"), /review-security\.md no longer mentions scanners/);
});
