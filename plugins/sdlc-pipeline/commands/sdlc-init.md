---
description: Set up the SDLC pipeline in the current project — scaffold the workspace, install the ADR template, learn the project's conventions, and write the pipeline rules into CLAUDE.md.
argument-hint: [nothing — run once per project]
---

Set up the SDLC pipeline in this project. Run once; running again updates in place without
destroying existing work.

## Steps

1. **Invoke the `sdlc-protocol` skill** so you know the layout you are creating.

The protocol core is all you need; read from its `sections/` directory only if the core points you at something — protocol section 0.

2. **Scaffold the workspace** at the project root:
   - `.sdlc/` with `registry.json` containing `{"version":1,"features":[]}` if it does not
     already exist. Never overwrite an existing registry or any existing feature workspace.
   - `docs/adr/` and copy the ADR template from
     `${CLAUDE_PLUGIN_ROOT}/templates/adr-template.md` to `docs/adr/0000-template.md`.
   - If `docs/adr/` already holds ADRs, leave them alone and report the highest number so
     the architect continues the sequence rather than colliding.

3. **Write the pipeline rules into `CLAUDE.md`.** Read
   `${CLAUDE_PLUGIN_ROOT}/templates/claude-md-section.md` and merge it into the project's
   `CLAUDE.md` under a `# SDLC Pipeline` heading. If `CLAUDE.md` exists, append the section
   and do not touch anything else in the file. If the section is already there, replace just
   that section. These rules must live in the project's own `CLAUDE.md` — a plugin cannot
   contribute project context any other way.

4. **Learn the project's conventions** — this is what makes the pipeline fit *this*
   codebase rather than a generic one. Inspect and record:
   - Language, framework, and versions; the package manager
   - The exact commands for build, lint, type check, test, and dev server — read them from
     `package.json` scripts, `Makefile`, `pyproject.toml`, `pubspec.yaml`, or the CI config
     rather than assuming
   - Directory structure and layering conventions
   - Test framework, test file locations, and naming
   - The design system or component library, if any
   - Error handling and logging conventions
   - How the app runs locally, including the dev server port
   - **Scanners** — which deterministic analysers are already installed, so the review phase can
     hand their output to the security lens instead of leaving it to a model's reading. Look for
     `semgrep` (static analysis), `gitleaks` (secrets) and `osv-scanner` (known-vulnerable
     dependencies) on the PATH. **Never install one**; the pipeline needs nothing it does not
     already have, and a project that has none records that plainly.

     For each one found, read its `--help` for the installed version and record the exact command
     that writes **SARIF** (or JSON) to a file you can name, in a `## Scanners` table in
     `project-conventions.md`: tool, version, command with `<out>` where the output path goes,
     whether it needs the network, and a time limit (default 120 seconds). Two rules for the
     command, because both are easy to get wrong:
     - `gitleaks` **must** carry `--redact`. Its report is written into the feature workspace,
       which is committed; an unredacted report copies the secret it found into git history.
     - Prefer the form that works offline, and say so where it cannot (`osv-scanner` needs its
       advisory database; `semgrep --config auto` fetches rules). A project that forbids that
       network use records the tool as `disabled` rather than a command.

     Write `none installed` when nothing was found. That is an answer, not a blank. The review lead
     checks the recorded command before running it and refuses one that does not start with one of
     the three tool names, or a `gitleaks` one without `--redact`, so a hand-edited table cannot
     route around these rules.

   Write this to `.sdlc/project-conventions.md`. Every agent reads it, so **be exact about
   commands** — a wrong test command makes QA report false failures. Where you could not
   determine something, write "unknown" rather than a guess, and list what the human should
   fill in.

5. **Detect the surface** so phases can be skipped honestly: does this project have a UI
   (web, mobile, both, none)? Record it in `project-conventions.md`. If there is no UI, the
   design, Figma, UX audit, and UI QA phases will be skipped with that as the recorded reason.

5b. **Ask about Figma, once, and record the answer either way.** Skip this only when step 5 found
   no UI at all. Ask the human directly:

   > Does this project have Figma design files?
   > · Yes — I have Figma file URLs · No Figma · Not yet, but we will add them

   On **yes**, ask for the URLs, and for each one what it holds (product screens, design system,
   flows) and which surfaces it covers. Then **verify each URL by actually reading its metadata
   through Figma** before you record it. A URL that does not resolve is worse than no URL, because
   every agent downstream will trust it. Record which access path worked — the Figma MCP server, a
   REST token in the environment, or neither.

   Write `.sdlc/figma.json` per the `sdlc-figma-design` skill, section 1: `available`, `access`,
   the file list with keys and roles, and the frame-naming convention if the team has one. Note
   the token by variable name if one is in use, never its value.

   On **no** or **not yet**, write `.sdlc/figma.json` with `available: false` and the reason. That
   record is the point of asking: it is what stops every later run from asking again. Tell the
   human that `/sdlc-figma-design link` adds files whenever they appear.

   Nothing here blocks setup. If Figma is unreachable or the human does not know, write
   `available: unknown` with what you tried, and say in your report that the first feature will
   ask again.

6. **Suggest, do not impose, git hygiene.** Report whether `.sdlc/` should be committed and
   let the human decide:
   - **Commit it** (recommended) — the decision history, PRDs, and investigations live
     beside the code they produced and are reviewable in pull requests.
   - **Ignore it** — add `.sdlc/` to `.gitignore` if the team wants the workspace local.

   `docs/adr/` should always be committed.

7. **Report** what you created, the conventions you detected, the commands you will use for
   verification, whether a Figma design source is registered and which access path reached it,
   anything marked unknown, and the exact command to start the first feature.

Do not create a sample feature, and do not run the pipeline. Setup only.
