#!/usr/bin/env node
/*
 * build.mjs — generate the README diagrams as standalone SVG files.
 *
 *   node docs/diagrams/src/build.mjs
 *
 * Writes docs/diagrams/<name>-light.svg and <name>-dark.svg. Zero dependencies.
 *
 * The geometry lives here, in one place, so a label or a node can be changed and
 * both skins regenerate. Do not hand-edit the SVG files. The README picks the
 * skin with <picture>, so it follows the reader's colour scheme.
 *
 * Why not plain HTML+SVG with web fonts: GitHub renders an <img src="x.svg"> in a
 * sandbox that loads no external fonts and runs no script. Everything here is
 * therefore static, self-contained, and set in system font stacks.
 *
 * Design rules followed (they are the diagram-design skill's, which this was
 * drawn with): one idea per diagram, at most nine nodes and twelve arrows, accent
 * colour on at most two elements, orthogonal connectors only, every arrow label on
 * an opaque mask clear of its stroke, no shadows, structure on a 4px grid.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const OUT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

/* ---------- skins ---------- */

const SKINS = {
  light: {
    paper: "#f5f5f5", paper2: "#ececec", ink: "#2d3142", muted: "#4f5d75", soft: "#5a6580",
    rule: "rgba(45,49,66,0.12)", ruleSolid: "#bfc0c0", accent: "#bf4520",
    accentTint: "rgba(191,69,32,0.08)", link: "#2e5aa8",
  },
  dark: {
    paper: "#2d3142", paper2: "#393e53", ink: "#f5f5f5", muted: "#bfc0c0", soft: "#949eb2",
    rule: "rgba(245,245,245,0.12)", ruleSolid: "rgba(191,192,192,0.25)", accent: "#f08a59",
    accentTint: "rgba(240,138,89,0.10)", link: "#739fdf",
  },
};

const SANS = `-apple-system, BlinkMacSystemFont, "Segoe UI", Helvetica, Arial, sans-serif`;
const MONO = `ui-monospace, SFMono-Regular, Menlo, Consolas, "Liberation Mono", monospace`;

const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/* ---------- primitives ---------- */

function makeCanvas(c, w, h) {
  const parts = { back: [], arrows: [], nodes: [], labels: [] };

  const text = (x, y, s, { size = 12, weight = 400, fill = c.ink, family = SANS, anchor = "middle", spacing, italic } = {}) =>
    `<text x="${x}" y="${y}" font-family='${family}' font-size="${size}" font-weight="${weight}" fill="${fill}" text-anchor="${anchor}"` +
    `${spacing ? ` letter-spacing="${spacing}"` : ""}${italic ? ' font-style="italic"' : ""}>${esc(s)}</text>`;

  return {
    w, h, parts, text,

    /** A box with an eyebrow, a name and up to three sublabel lines. */
    node({ x, y, w: bw, h: bh, eyebrow, name, sub = [], kind = "default" }) {
      const focal = kind === "focal";
      const fill = focal ? c.accentTint : kind === "store" ? c.paper2 : kind === "ext" ? "none" : c.paper;
      const stroke = focal ? c.accent : kind === "ext" ? c.soft : c.muted;
      const dash = kind === "ext" ? ' stroke-dasharray="5 4"' : "";
      const cx = x + bw / 2;
      const out = [`<rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="6" fill="${c.paper}"/>`,
        `<rect x="${x}" y="${y}" width="${bw}" height="${bh}" rx="6" fill="${fill}" stroke="${stroke}" stroke-width="${focal ? 1.6 : 1.2}"${dash}/>`];
      let ty = y + 20;
      if (eyebrow) {
        out.push(text(cx, ty, eyebrow, { size: 10, family: MONO, fill: focal ? c.accent : c.soft, spacing: "0.8", weight: 600 }));
        ty += 20;
      }
      out.push(text(cx, ty, name, { size: 14, weight: 700 }));
      ty += 18;
      for (const line of sub) { out.push(text(cx, ty, line, { size: 12, fill: c.muted })); ty += 16; }
      parts.nodes.push(out.join("\n"));
    },

    /** A dashed region that groups nodes, with a mono label in its top-left corner. */
    region({ x, y, w: rw, h: rh, label }) {
      parts.back.push(
        `<rect x="${x}" y="${y}" width="${rw}" height="${rh}" rx="8" fill="${c.paper2}" fill-opacity="0.45" stroke="${c.ruleSolid}" stroke-width="1.2" stroke-dasharray="6 5"/>` +
        text(x + 14, y + 22, label, { size: 11, family: MONO, fill: c.soft, anchor: "start", weight: 600 }));
    },

    /** An orthogonal connector with rounded elbows. kind: main | accent | dash | link */
    arrow(points, { kind = "main", r = 8 } = {}) {
      const col = kind === "accent" ? c.accent : kind === "link" ? c.link : c.muted;
      const dash = kind === "dash" ? ' stroke-dasharray="5 4"' : "";
      let d = `M${points[0][0]} ${points[0][1]}`;
      for (let i = 1; i < points.length; i++) {
        const [px, py] = points[i - 1], [cx, cy] = points[i];
        if (i < points.length - 1) {
          const [nx, ny] = points[i + 1];
          const l1 = Math.hypot(cx - px, cy - py), l2 = Math.hypot(nx - cx, ny - cy);
          const rr = Math.min(r, l1 / 2, l2 / 2);
          const sx = cx - ((cx - px) / l1) * rr, sy = cy - ((cy - py) / l1) * rr;
          const ex = cx + ((nx - cx) / l2) * rr, ey = cy + ((ny - cy) / l2) * rr;
          d += ` L${sx} ${sy} Q${cx} ${cy} ${ex} ${ey}`;
        } else d += ` L${cx} ${cy}`;
      }
      parts.arrows.push(`<path d="${d}" fill="none" stroke="${col}" stroke-width="1.4"${dash} marker-end="url(#m-${kind === "dash" ? "main" : kind})"/>`);
    },

    /** An arrow label on an opaque mask. (cx, cy) is the centre; keep it clear of the stroke. */
    label(cx, cy, s) {
      const wd = s.length * 6.6 + 10;
      parts.labels.push(
        `<rect x="${cx - wd / 2}" y="${cy - 8}" width="${wd}" height="16" rx="2" fill="${c.paper}"/>` +
        text(cx, cy + 3.5, s.toUpperCase(), { size: 10, family: MONO, fill: c.soft, spacing: "0.6", weight: 600 }));
    },

    /** A short italic annotation, set as a callout. */
    note(x, y, lines, { anchor = "start" } = {}) {
      lines.forEach((ln, i) => parts.labels.push(text(x, y + i * 17, ln, { size: 13, fill: c.muted, anchor, italic: true, family: `Georgia, "Times New Roman", serif` })));
    },

    /** A horizontal legend strip along the bottom. items: [{kind, label}] */
    legend(y, items) {
      let x = 32;
      parts.labels.push(`<line x1="32" y1="${y - 14}" x2="${w - 32}" y2="${y - 14}" stroke="${c.rule}" stroke-width="1"/>`);
      for (const it of items) {
        const focal = it.kind === "focal";
        const stroke = focal ? c.accent : it.kind === "ext" ? c.soft : c.muted;
        const fill = focal ? c.accentTint : it.kind === "store" ? c.paper2 : "none";
        const dash = it.kind === "ext" ? ' stroke-dasharray="3 3"' : "";
        if (it.kind === "arrow" || it.kind === "adash") {
          parts.labels.push(`<line x1="${x}" y1="${y + 4}" x2="${x + 22}" y2="${y + 4}" stroke="${c.muted}" stroke-width="1.4"${it.kind === "adash" ? ' stroke-dasharray="5 4"' : ""}/>`);
        } else {
          parts.labels.push(`<rect x="${x}" y="${y - 2}" width="22" height="12" rx="2" fill="${fill}" stroke="${stroke}" stroke-width="1.2"${dash}/>`);
        }
        parts.labels.push(text(x + 30, y + 8, it.label, { size: 11, fill: c.muted, anchor: "start" }));
        x += 30 + it.label.length * 6 + 28;
      }
    },

    render(title, desc) {
      const marker = (id, col) =>
        `<marker id="m-${id}" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse"><path d="M0 0 L10 5 L0 10 z" fill="${col}"/></marker>`;
      return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" role="img" aria-labelledby="t d">
<title id="t">${esc(title)}</title>
<desc id="d">${esc(desc)}</desc>
<defs>${marker("main", c.muted)}${marker("accent", c.accent)}${marker("link", c.link)}</defs>
<rect width="${w}" height="${h}" fill="${c.paper}"/>
${parts.back.join("\n")}
${parts.arrows.join("\n")}
${parts.nodes.join("\n")}
${parts.labels.join("\n")}
</svg>
`;
    },
  };
}

/* ---------- 1. the journey of one feature ---------- */

function journey(c) {
  const k = makeCanvas(c, 880, 400);
  const W = 168, H = 96, GAP = 48, X0 = 32, R1 = 56, R2 = 216;
  const col = (i) => X0 + i * (W + GAP);

  k.node({ x: col(0), y: R1, w: W, h: H, eyebrow: "01 · Intake", name: "Scope the request", sub: ["questions, assumptions", "never blocks research"] });
  k.node({ x: col(1), y: R1, w: W, h: H, eyebrow: "02 · Research", name: "Three lenses at once", sub: ["code · prior art", "hard constraints"] });
  k.node({ x: col(2), y: R1, w: W, h: H, eyebrow: "03 · Product", name: "PRD and stories", sub: ["critic and business", "analyst audit it"] });
  k.node({ x: col(3), y: R1, w: W, h: H, eyebrow: "04 · Design", name: "UX, Figma, audit", sub: ["audited before any", "code exists"] });

  k.node({ x: col(0), y: R2, w: W, h: H, eyebrow: "05 · Plan", name: "Architecture, tests", sub: ["QA writes the tests", "before the code"] });
  k.node({ x: col(1), y: R2, w: W, h: H, eyebrow: "06 · Build cycle", name: "Implement, review, QA", sub: ["repeats until every", "gate passes"], kind: "focal" });
  k.node({ x: col(2), y: R2, w: W, h: H, eyebrow: "07 · Release gate", name: "Audits every sign-off", sub: ["only it declares", "ship-readiness"], kind: "focal" });
  k.node({ x: col(3), y: R2, w: W, h: H, eyebrow: "Or", name: "Escalate to a human", sub: ["with options, never a", "pass nobody earned"], kind: "ext" });

  const mid1 = R1 + H / 2, mid2 = R2 + H / 2;
  for (let i = 0; i < 3; i++) k.arrow([[col(i) + W, mid1], [col(i + 1), mid1]]);
  // end of row 1 wraps to the start of row 2 through the gap between the rows
  k.arrow([[col(3) + W / 2, R1 + H], [col(3) + W / 2, 188], [col(0) + W / 2, 188], [col(0) + W / 2, R2]]);
  k.arrow([[col(0) + W, mid2], [col(1), mid2]]);
  k.arrow([[col(1) + W, mid2], [col(2), mid2]], { kind: "accent" });
  k.arrow([[col(2) + W, mid2], [col(3), mid2]], { kind: "dash" });
  k.label(col(2) + W + GAP / 2, mid2 - 20, "budget");

  k.legend(372, [{ kind: "default", label: "A phase, with its own independent check" }, { kind: "focal", label: "Where the loop and the verdict live" }, { kind: "ext", label: "Exit when stuck" }]);
  return k.render(
    "The journey of one feature",
    "Seven steps from intake to the release gate: scope, research in three parallel lenses, product, design, architecture with a test plan written before the code, a build cycle that repeats until every gate passes, and a release gate. A budget overrun escalates to a human instead.");
}

/* ---------- 2. nobody signs off on their own work ---------- */

function duties(c) {
  const k = makeCanvas(c, 880, 560);
  const LX = 32, LW = 296, RX = 456, RW = 392, H = 64;
  const rows = [
    { y: 76, left: ["Product owner", "PRD, stories, acceptance criteria"], right: ["Product critic and business analyst", "uncovered scenarios, unsupported claims"] },
    { y: 160, left: ["UX designer", "flows, screens, states"], right: ["UX auditor", "usability and accessibility, before code"] },
    { y: 244, left: ["QA, test plan", "cases from acceptance criteria"], right: ["Architect and product owner", "missing failure modes, uncovered criteria"] },
    { y: 328, left: ["Implementer", "code and the tests it owes"], right: ["Review lenses, then QA", "build verified once, every claim re-checked"] },
  ];
  k.parts.labels.push(k.text(LX, 52, "PRODUCES", { size: 10, family: MONO, fill: c.soft, anchor: "start", spacing: "1", weight: 600 }));
  k.parts.labels.push(k.text(RX, 52, "INDEPENDENTLY CHECKED BY", { size: 10, family: MONO, fill: c.soft, anchor: "start", spacing: "1", weight: 600 }));

  rows.forEach((r, i) => {
    k.node({ x: LX, y: r.y, w: LW, h: H, name: r.left[0], sub: [r.left[1]] });
    k.node({ x: RX, y: r.y, w: RW, h: H, name: r.right[0], sub: [r.right[1]] });
    const my = r.y + H / 2;
    k.arrow([[LX + LW, my], [RX, my]]);
    k.label((LX + LW + RX) / 2, my - 14, "checked by");
  });

  // the verdict sits underneath all of it
  k.node({ x: LX, y: 440, w: 816, h: 64, eyebrow: "Last", name: "Release gate: audits everyone else's sign-off", sub: ["rejects any that is stale or states no limits; only it declares ship-readiness"], kind: "focal" });
  k.arrow([[RX + RW / 2, 328 + H], [RX + RW / 2, 440]], { kind: "accent" });
  k.label(RX + RW / 2 + 62, 392 + 12, "audits all");

  k.note(LX, 536, ["A reviewer may fix a typo, never a logic defect: whoever fixes it becomes its author."]);
  return k.render(
    "Nobody signs off on their own work",
    "Four producers, each paired with an independent checker: product owner with critic and business analyst, UX designer with UX auditor, the QA test plan with architect and product owner, the implementer with four review lenses and QA. The release gate audits every sign-off last and alone.");
}

/* ---------- 3. the filesystem is the bus ---------- */

function bus(c) {
  const k = makeCanvas(c, 880, 520);
  const AX = 32, AW = 152, SX = 264, SW = 352, RX = 696, RW = 152, H = 64;
  const ys = [108, 192, 276, 360];

  k.region({ x: 232, y: 64, w: 416, h: 384, label: ".sdlc/features/<slug>/" });
  k.node({ x: AX, y: 108, w: AW, h: 316, eyebrow: "23 agents", name: "Files, not chat", sub: ["Agents never talk", "to each other. Each", "reads named inputs,", "writes named outputs", "and appends to the log."], kind: "default" });

  const stores = [
    { eyebrow: "state.json", name: "Single source of truth", sub: ["gates, budget, spend; written last"], kind: "focal", label: "last", reader: { eyebrow: "/sdlc-status", name: "Where are we?", sub: ["position, gates, next step"] } },
    { eyebrow: "history/events.jsonl", name: "Append-only history", sub: ["every start and finish of a run"], kind: "store", label: "append", reader: { eyebrow: "Pipeline floor", name: "Live view", sub: ["derived from the log"] } },
    { eyebrow: "NN-phase/", name: "Artifacts", sub: ["partial until the final write"], kind: "store", label: "write", reader: { eyebrow: "/sdlc-resume", name: "Re-run what died", sub: ["log against artifacts"] } },
    { eyebrow: "issues/ and bus/", name: "Defects and questions", sub: ["every question states a default"], kind: "store", label: "open", reader: { eyebrow: "git", name: "Diffable history", sub: ["next to the code"] } },
  ];
  stores.forEach((s, i) => {
    const y = ys[i], my = y + H / 2;
    k.node({ x: SX, y, w: SW, h: H, eyebrow: s.eyebrow, name: s.name, sub: s.sub, kind: s.kind });
    k.node({ x: RX, y, w: RW, h: H, eyebrow: s.reader.eyebrow, name: s.reader.name, sub: s.reader.sub, kind: "ext" });
    k.arrow([[AX + AW, my], [SX, my]], { kind: i === 0 ? "accent" : "main" });
    k.label((AX + AW + SX) / 2, my - 14, s.label);
    k.arrow([[SX + SW, my], [RX, my]], { kind: "dash" });
    k.label((SX + SW + RX) / 2 + 24, my - 14, "read");
  });

  k.note(32, 484, ["Everything is on disk, so a run survives a closed laptop and can be read by hand."]);
  k.legend(508, [{ kind: "arrow", label: "Written by agents" }, { kind: "adash", label: "Read by people and tools" }]);
  return k.render(
    "The filesystem is the bus",
    "Agents never talk to each other. They write into a feature workspace of four kinds of file: state.json, an append-only events log, phase artifacts, and issues and bus questions. People and tools read the same files: the status command, the live Pipeline Floor, the resume command and git.");
}

/* ---------- 4. one cycle ---------- */

function cycle(c) {
  const k = makeCanvas(c, 880, 560);
  const W = 132, H = 88, Y = 96;
  const X = [30, 202, 374, 546, 718];

  k.node({ x: X[0], y: Y, w: W, h: H, eyebrow: "Build", name: "Implement", sub: ["one agent per task,", "file-disjoint"] });
  k.node({ x: X[1], y: Y, w: W, h: H, eyebrow: "Verify once", name: "Review lead", sub: ["build, suite, smoke,", "re-checks claims"] });
  k.node({ x: X[2], y: Y, w: W, h: H, eyebrow: "In parallel", name: "Review lenses", sub: ["five on standard,", "fewer on small tracks"] });
  k.node({ x: X[3], y: Y, w: W, h: H, eyebrow: "Then, in order", name: "QA", sub: ["functional first,", "then the UI"] });
  k.node({ x: X[4], y: Y, w: W, h: H, eyebrow: "Decides", name: "Release gate", sub: ["ship, another cycle,", "or escalate"], kind: "focal" });

  k.node({ x: 374, y: 272, w: 304, h: 72, eyebrow: "Triage", name: "Route by cause, not symptom", sub: ["issues sharing a root cause are one fix"] });
  k.node({ x: 422, y: 408, w: 208, h: 72, eyebrow: "Cause unproven", name: "Debugger", sub: ["proves it before anyone fixes it"], kind: "focal" });
  k.node({ x: 718, y: 272, w: W, h: 72, eyebrow: "Budget spent", name: "Escalate", sub: ["options for a human"], kind: "ext" });

  const my = Y + H / 2;
  for (let i = 0; i < 4; i++) k.arrow([[X[i] + W, my], [X[i + 1], my]], { kind: i === 3 ? "accent" : "main" });

  // findings fall out of the lenses and QA into triage
  k.arrow([[X[2] + 40, Y + H], [X[2] + 40, 272]]);
  k.label(X[2] + 40 + 44, 228, "findings");
  k.arrow([[X[3] + 92, Y + H], [X[3] + 92, 272]]);

  // a visible cause goes straight back to the implementer
  k.arrow([[374, 308], [112, 308], [112, Y + H]]);
  k.label(244, 294, "cause visible");
  // an unproven one goes through the debugger first
  k.arrow([[526, 344], [526, 408]]);
  k.label(526 + 44, 376, "unproven");
  k.arrow([[422, 444], [60, 444], [60, Y + H]]);
  k.label(244, 430, "root cause + test");

  // the gate loops back, or stops the run
  k.arrow([[X[4] + W / 2, Y], [X[4] + W / 2, 60], [X[0] + W / 2, 60], [X[0] + W / 2, Y]], { kind: "accent" });
  k.label(440, 60, "another cycle");
  k.arrow([[X[4] + W / 2, Y + H], [X[4] + W / 2, 272]], { kind: "dash" });
  k.label(X[4] + W / 2 + 46, 228, "budget");

  k.note(30, 520, ["An issue reopened twice cannot be fixed again without an investigation."]);
  return k.render(
    "One cycle of the build loop",
    "The implementer builds. The review lead verifies once, then five lenses review in parallel, then functional QA and UI QA run in order. Findings go to triage: a visible cause goes straight to the implementer, an unproven one goes to the debugger first. The release gate either ships, opens another cycle, or escalates to a human when the budget is spent.");
}

/* ---------- 5. what a run costs ---------- */

function cost(c) {
  const k = makeCanvas(c, 880, 456);
  const tracks = [
    { name: "trivial", fits: "copy, config, a constant", runs: 12, tokens: "2.4M", cycles: 1, tasks: 1 },
    { name: "small", fits: "one contained change", runs: 35, tokens: "7M", cycles: 2, tasks: 3 },
    { name: "standard", fits: "a normal feature", runs: 75, tokens: "15M", cycles: 3, tasks: 8, focal: true },
    { name: "large", fits: "new subsystem, migration, auth", runs: 140, tokens: "28M", cycles: 5, tasks: 15 },
  ];
  const BX = 232, SCALE = 2.8;   // 140 runs -> 392px
  k.parts.labels.push(k.text(32, 52, "TRACK", { size: 10, family: MONO, fill: c.soft, anchor: "start", spacing: "1", weight: 600 }));
  k.parts.labels.push(k.text(BX, 52, "RUN CEILING (budget.runs), AND THE TOKENS IT IS PRICED AT", { size: 10, family: MONO, fill: c.soft, anchor: "start", spacing: "1", weight: 600 }));

  tracks.forEach((t, i) => {
    const y = 76 + i * 64;
    const bw = Math.round((t.runs * SCALE) / 4) * 4;
    k.parts.nodes.push(k.text(32, y + 16, t.name, { size: 15, weight: 700, anchor: "start" }));
    k.parts.nodes.push(k.text(32, y + 34, t.fits, { size: 12, fill: c.muted, anchor: "start" }));
    k.parts.nodes.push(
      `<rect x="${BX}" y="${y}" width="${bw}" height="40" rx="4" fill="${t.focal ? c.accentTint : c.paper2}" stroke="${t.focal ? c.accent : c.muted}" stroke-width="${t.focal ? 1.6 : 1.2}"/>`);
    k.parts.nodes.push(k.text(BX + bw + 14, y + 17, `${t.runs} runs · ${t.tokens} tokens`, { size: 14, weight: 700, anchor: "start", fill: t.focal ? c.accent : c.ink }));
    k.parts.nodes.push(k.text(BX + bw + 14, y + 33, `${t.cycles} cycle${t.cycles > 1 ? "s" : ""} · ${t.tasks} task${t.tasks > 1 ? "s" : ""} in the workplan`, { size: 11, fill: c.muted, anchor: "start" }));
  });

  k.note(32, 356, ["One agent run costs about 200k tokens, whatever launched it. That is why", "the ceiling counts runs: a cycle count never stopped the largest cycle, the first."]);
  k.note(32, 408, ["A change that defines or alters an authorization check, a payment path, a migration or personal-data handling", "is standard at minimum, whatever the size of the diff."]);
  return k.render(
    "What a feature may spend",
    "A bar chart of the run ceiling per track. Trivial 12 runs and 2.4M tokens, small 35 and 7M, standard 75 and 15M, large 140 and 28M. A run costs about 200k tokens, so the run count is the ceiling that binds.");
}

/* ---------- write ---------- */

const DIAGRAMS = { journey, duties, bus, cycle, cost };
let n = 0;
for (const [name, fn] of Object.entries(DIAGRAMS)) {
  for (const [skin, colours] of Object.entries(SKINS)) {
    const file = path.join(OUT, `${name}-${skin}.svg`);
    fs.writeFileSync(file, fn(colours));
    n++;
  }
}
process.stdout.write(`wrote ${n} SVG files to ${path.relative(process.cwd(), OUT) || "."}\n`);
