#!/usr/bin/env node
/*
 * validate.mjs — structural checks for the sdlc-pipeline plugin.
 *
 * `claude plugin validate` checks that the manifest installs. It does not check
 * that the pieces agree with each other, and in this repo they have to: an agent
 * id lives in its own file, in build-floor.mjs, in pipeline-floor.html and in the
 * protocol, and nothing but discipline keeps those four in step.
 *
 *   node scripts/validate.mjs          run every check, exit 1 on any error
 *   node scripts/validate.mjs --json   machine-readable result
 *
 * Zero dependencies. Node 18+. Read-only: it never writes to the tree.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PLUGIN = path.join(ROOT, "plugins", "sdlc-pipeline");
const rel = (p) => path.relative(ROOT, p).split(path.sep).join("/");

const errors = [];
const warnings = [];
const err = (check, msg) => errors.push({ check, msg });
const warn = (check, msg) => warnings.push({ check, msg });

// Normalised to LF: a Windows checkout with autocrlf turns every file into CRLF,
// and the patterns below would then quietly match nothing.
const read = (p) => fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const exists = (p) => fs.existsSync(p);
const list = (dir, ext) =>
  exists(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith(ext)).sort() : [];

/* Agents that may legitimately omit `tools:` — with the reason, so the
   exemption is a decision someone made, not a gap nobody noticed. */
const TOOLS_EXEMPT = {
  "sdlc-figma-designer":
    "Figma MCP tool names are prefixed per install, so the agent inherits the session's tools by design",
};
const MODELS = new Set(["opus", "sonnet", "haiku", "inherit"]);

/* Agents the Pipeline Floor deliberately has no desk for. */
const NO_DESK = new Set(["sdlc-contract-steward", "sdlc-integration-qa"]);

/* Desks build-floor.mjs knows but pipeline-floor.html does not yet draw. Their
   runs show up on the floor as a reported gap rather than a desk. Real, known,
   and a UI change rather than a fix — so a warning, not a failure. Remove an
   entry once its desk is drawn; the check below fails if you forget. */
const KNOWN_UNDRAWN = new Set(["sdlc-business-analyst", "sdlc-product-critic", "sdlc-figma-designer"]);

function frontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!m) return null;
  const out = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z_-]+):\s*(.*)$/.exec(line);
    if (kv) out[kv[1]] = kv[2].trim();
  }
  return out;
}

/* ---------- 1. manifests ---------- */
function checkManifests() {
  const c = "manifest";
  const parse = (p) => {
    try { return JSON.parse(read(p)); }
    catch (e) { err(c, `${rel(p)} is not valid JSON: ${e.message}`); return null; }
  };
  const market = parse(path.join(ROOT, ".claude-plugin", "marketplace.json"));
  const plugin = parse(path.join(PLUGIN, ".claude-plugin", "plugin.json"));
  if (plugin) {
    for (const k of ["name", "description", "license"]) {
      if (!plugin[k]) err(c, `plugin.json is missing "${k}"`);
    }
    if (plugin.version !== undefined && !/^\d+\.\d+\.\d+([-+][\w.]+)?$/.test(String(plugin.version))) {
      err(c, `plugin.json version "${plugin.version}" is not semver`);
    }
  }
  if (market) {
    if (!market.name) err(c, 'marketplace.json is missing "name"');
    for (const p of market.plugins || []) {
      const src = path.join(ROOT, p.source || "");
      if (!p.source || !exists(src)) err(c, `marketplace plugin "${p.name}" source "${p.source}" does not exist`);
      if (plugin && p.name !== plugin.name) {
        err(c, `marketplace lists "${p.name}" but plugin.json is named "${plugin.name}"`);
      }
    }
  }
  if (market && plugin) {
    const mv = (market.plugins || [])[0]?.version;
    if (mv !== undefined && plugin.version !== undefined && mv !== plugin.version) {
      err(c, `version differs: marketplace ${mv} vs plugin.json ${plugin.version}`);
    }
  }
}

/* ---------- 2. agents, commands, skills ---------- */
function checkAgents() {
  const c = "agents";
  const dir = path.join(PLUGIN, "agents");
  const ids = [];
  for (const f of list(dir, ".md")) {
    const id = f.slice(0, -3);
    ids.push(id);
    const fm = frontmatter(read(path.join(dir, f)));
    if (!fm) { err(c, `${rel(path.join(dir, f))} has no frontmatter`); continue; }
    if (fm.name !== id) err(c, `${f}: frontmatter name "${fm.name}" does not match the filename`);
    if (!fm.description) err(c, `${f}: missing description`);
    if (!MODELS.has(fm.model)) err(c, `${f}: model "${fm.model}" is not one of ${[...MODELS].join("/")}`);
    if (!fm.tools && !TOOLS_EXEMPT[id]) {
      err(c, `${f}: no "tools:" line, so the agent inherits every tool. Add one, or record why in TOOLS_EXEMPT`);
    }
    if (fm.tools && TOOLS_EXEMPT[id]) warn(c, `${id} is in TOOLS_EXEMPT but now declares tools — drop the exemption`);
  }
  return ids;
}

function checkCommands() {
  const c = "commands";
  const dir = path.join(PLUGIN, "commands");
  for (const f of list(dir, ".md")) {
    const fm = frontmatter(read(path.join(dir, f)));
    if (!fm || !fm.description) err(c, `commands/${f}: missing frontmatter description`);
  }
}

function checkSkills() {
  const c = "skills";
  const dir = path.join(PLUGIN, "skills");
  for (const d of exists(dir) ? fs.readdirSync(dir) : []) {
    const file = path.join(dir, d, "SKILL.md");
    if (!exists(file)) { err(c, `skills/${d} has no SKILL.md`); continue; }
    const fm = frontmatter(read(file));
    if (!fm) { err(c, `skills/${d}/SKILL.md has no frontmatter`); continue; }
    if (fm.name !== d) err(c, `skills/${d}/SKILL.md: name "${fm.name}" does not match its directory`);
    if (!fm.description) err(c, `skills/${d}/SKILL.md: missing description`);
  }
}

/* ---------- 3. protocol sections and plugin-root paths ---------- */
function checkProtocol() {
  const c = "protocol";
  const skill = path.join(PLUGIN, "skills", "sdlc-protocol");
  const text = read(path.join(skill, "SKILL.md"));
  const sectionsDir = path.join(skill, "sections");
  const referenced = new Set([...text.matchAll(/`([a-z0-9-]+\.md)`/g)].map((m) => m[1]));
  const onDisk = new Set(list(sectionsDir, ".md"));
  for (const f of onDisk) {
    if (!referenced.has(f)) err(c, `sections/${f} exists but the protocol's section table never names it`);
  }
  for (const f of [...text.matchAll(/\|\s*[0-9a-z, ]+\s*\|\s*`([a-z0-9-]+\.md)`/g)].map((m) => m[1])) {
    if (!onDisk.has(f)) err(c, `the protocol's section table names ${f} but it is not in sections/`);
  }

  // Every ${CLAUDE_PLUGIN_ROOT}/... path in the plugin must resolve.
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  for (const file of walk(PLUGIN).filter((f) => /\.(md|json)$/.test(f))) {
    for (const m of read(file).matchAll(/\$\{CLAUDE_PLUGIN_ROOT\}\/([A-Za-z0-9_./-]+)/g)) {
      const target = m[1].replace(/[.,;:)]+$/, "");
      if (/[<>*]/.test(target)) continue;
      if (!exists(path.join(PLUGIN, target))) err(c, `${rel(file)} points at \${CLAUDE_PLUGIN_ROOT}/${target}, which does not exist`);
    }
  }
}

/* ---------- 4. the roster, held in four places ---------- */
function setLiteral(src, startPattern) {
  const i = src.search(startPattern);
  if (i < 0) return null;
  const end = src.indexOf("]);", i);
  return new Set([...src.slice(i, end).matchAll(/"(sdlc-[a-z0-9-]+)"/g)].map((m) => m[1]));
}

function checkRoster(agentIds) {
  const c = "roster";
  const build = read(path.join(PLUGIN, "templates", "build-floor.mjs"));
  const html = read(path.join(PLUGIN, "templates", "pipeline-floor.html"));
  const agents = new Set(agentIds);

  const desks = setLiteral(build, /const DESK_IDS = new Set\(\[/);
  if (!desks) { err(c, "could not find DESK_IDS in build-floor.mjs"); return; }

  // Implementers fan out as -a/-b/-c desks; they all stand for sdlc-implementer.
  const deskAgent = (d) => d.replace(/^(sdlc-implementer)-[a-z]$/, "$1");

  const gateBlock = /const AGENT_GATE = [\s\S]*?\}\);/.exec(build);
  const gated = new Set(gateBlock ? [...gateBlock[0].matchAll(/"(sdlc-[a-z0-9-]+)":/g)].map((m) => m[1]) : []);
  if (!gated.size) err(c, "could not find AGENT_GATE in build-floor.mjs");

  const htmlIds = new Set([...html.matchAll(/\bid:\s*"(sdlc-[a-z0-9-]+)"/g)].map((m) => m[1]));

  for (const d of desks) {
    if (!agents.has(deskAgent(d))) err(c, `build-floor.mjs DESK_IDS has "${d}" but there is no agents/${deskAgent(d)}.md`);
    if (!htmlIds.has(d) && !KNOWN_UNDRAWN.has(d)) err(c, `"${d}" is a desk in build-floor.mjs but pipeline-floor.html draws no such desk`);
    if (!htmlIds.has(d) && KNOWN_UNDRAWN.has(d)) warn(c, `"${d}" has no desk in pipeline-floor.html (known: its runs appear as a gap)`);
    if (htmlIds.has(d) && KNOWN_UNDRAWN.has(d)) err(c, `"${d}" is drawn now — remove it from KNOWN_UNDRAWN`);
  }
  for (const d of htmlIds) {
    if (!desks.has(d)) err(c, `pipeline-floor.html draws "${d}" but build-floor.mjs DESK_IDS does not know it`);
  }
  for (const g of gated) {
    if (!agents.has(g)) err(c, `build-floor.mjs AGENT_GATE maps "${g}" but there is no such agent`);
  }
  for (const a of agents) {
    if (NO_DESK.has(a)) continue;
    if (!gated.has(a) && !desks.has(a) && ![...desks].some((d) => deskAgent(d) === a)) {
      err(c, `agent "${a}" has no desk and no gate mapping in the Pipeline Floor (add it to build-floor.mjs and pipeline-floor.html, or list it in NO_DESK)`);
    }
  }

  // The Agent -> Gate table in the orchestrator is the stated source of truth.
  const orch = read(path.join(PLUGIN, "commands", "sdlc.md"));
  const tableAgents = new Set([...orch.matchAll(/^\|\s*\d+\s*\|\s*`?(sdlc-[a-z0-9-]+)/gm)].map((m) => m[1]));
  for (const a of tableAgents) {
    if (!agents.has(a)) err(c, `commands/sdlc.md lists "${a}" but there is no such agent`);
  }
}

/* ---------- 5. the event vocabulary ---------- */
function checkEvents() {
  const c = "events";
  const proto = read(path.join(PLUGIN, "skills", "sdlc-protocol", "SKILL.md"));
  const block = /Events:\s*([\s\S]*?)\.\n/.exec(proto);
  if (!block) { warn(c, "could not find the Events list in the protocol"); return; }
  const known = new Set([...block[1].matchAll(/`([a-z_]+)`/g)].map((m) => m[1]));
  const build = read(path.join(PLUGIN, "templates", "build-floor.mjs"));
  const used = new Set([...build.matchAll(/\bevent\s*===\s*"([a-z_]+)"/g)].map((m) => m[1]));
  for (const e of used) {
    if (!known.has(e)) err(c, `build-floor.mjs reads event "${e}", which the protocol does not define`);
  }
}

/* ---------- 6. docs that name a setting the protocol retired ---------- */
function checkRetiredNames() {
  const c = "docs";
  const files = [path.join(ROOT, "README.md"), path.join(ROOT, "docs", "sdlc", "README.md")];
  for (const f of files) {
    read(f).split(/\r?\n/).forEach((line, i) => {
      if (/\bmax_cycles\b/.test(line)) {
        err(c, `${rel(f)}:${i + 1} names max_cycles; the protocol replaced it with budget.cycles (section 7b)`);
      }
    });
  }
}

/* ---------- 7. relative links in the markdown docs ---------- */
function checkLinks() {
  const c = "links";
  const files = [path.join(ROOT, "README.md"), ...fs.readdirSync(path.join(ROOT, "docs"), { recursive: true })
    .filter((f) => String(f).endsWith(".md")).map((f) => path.join(ROOT, "docs", String(f)))];
  for (const f of files) {
    const text = read(f).replace(/```[\s\S]*?```/g, "");
    for (const m of text.matchAll(/\]\(([^)\s]+)\)/g)) {
      const target = m[1].split("#")[0];
      if (!target || /^[a-z]+:/i.test(target)) continue;
      if (!exists(path.resolve(path.dirname(f), target))) err(c, `${rel(f)} links to ${m[1]}, which does not exist`);
    }
  }
}

/* ---------- 8. scanners: the three files that share a contract, and the one safety rule ---------- */
function checkScanners() {
  const c = "scanners";
  const parties = ["commands/sdlc-init.md", "agents/sdlc-review-lead.md", "agents/sdlc-review-security.md"];
  for (const p of parties) {
    if (!/scanner/i.test(read(path.join(PLUGIN, p)))) {
      err(c, `${p} no longer mentions scanners, but init records them, the lead runs them and the security lens reads them — all three or none`);
    }
  }
  // The rules that matter must hold where the command is EXECUTED. Writing them
  // into /sdlc-init alone guards the author of the conventions file, not the run:
  // a hand-edited table or an older init is executed by the lead as recorded.
  const lead = read(path.join(PLUGIN, "agents", "sdlc-review-lead.md"));
  const leadRules = [
    [/command lacks --redact/, "refuse a recorded gitleaks command that lacks --redact (`not run: command lacks --redact`)"],
    [/semgrep[\s\S]{0,40}gitleaks[\s\S]{0,40}osv-scanner/, "check a recorded command's first word against semgrep, gitleaks and osv-scanner before running it"],
    [/no security lens/, "skip scanners when the security lens does not run this cycle"],
    [/implementation join/, "skip scanners when launched as the implementation join"],
  ];
  for (const [re, what] of leadRules) {
    if (!re.test(lead)) err(c, `agents/sdlc-review-lead.md must ${what}`);
  }

  // A gitleaks report is written into the feature workspace, which is committed.
  // Unredacted, it copies the secret it found into git history.
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
  for (const file of walk(PLUGIN).filter((f) => f.endsWith(".md"))) {
    read(file).split("\n").forEach((line, i) => {
      if (/\bgitleaks\s+(detect|git|dir|protect|stdin)\b/.test(line) && !/--redact\b/.test(line)) {
        err(c, `${rel(file)}:${i + 1} runs gitleaks without --redact, which would write the secret into the workspace`);
      }
    });
  }
}

const agentIds = checkAgents();
checkManifests();
checkCommands();
checkSkills();
checkProtocol();
checkRoster(agentIds);
checkEvents();
checkRetiredNames();
checkLinks();
checkScanners();

if (process.argv.includes("--json")) {
  process.stdout.write(JSON.stringify({ ok: errors.length === 0, errors, warnings }, null, 2) + "\n");
} else {
  for (const w of warnings) process.stdout.write(`warn  [${w.check}] ${w.msg}\n`);
  for (const e of errors) process.stdout.write(`ERROR [${e.check}] ${e.msg}\n`);
  process.stdout.write(
    errors.length
      ? `\n${errors.length} error(s), ${warnings.length} warning(s)\n`
      : `ok — ${agentIds.length} agents checked, ${warnings.length} warning(s)\n`);
}
process.exit(errors.length ? 1 : 0);
