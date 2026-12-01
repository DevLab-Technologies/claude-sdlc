# Changelog

All notable changes to this project are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). No version number is assigned yet:
entries collect under **Unreleased** until a release is cut.

## [Unreleased]

### Added

- `scripts/validate.mjs` — structural checks that `claude plugin validate` does not make: manifests,
  agent and command frontmatter, protocol section files, `${CLAUDE_PLUGIN_ROOT}` paths, the agent
  roster held in `build-floor.mjs` and `pipeline-floor.html` (an agent with no desk, no gate mapping
  and no `NO_DESK` entry is an error), the event vocabulary, relative links, and names the protocol
  has retired. Run it with `npm run validate`. (@AbdLAzeem)
- `tests/build-floor.test.mjs` — thirteen behaviour tests that drive `build-floor.mjs` over fixture
  workspaces: run pairing, interrupted runs, parallel wall-clock versus sum-time, token attribution,
  prototype-key agent ids, corrupt log lines, blocking questions, and the command-line flags. The
  server tests bind port 0 and read the port back, so they cannot collide. Run them with
  `npm test`. (@AbdLAzeem)
- `.github/workflows/ci.yml` — runs both checks on Node 18, 20 and 22 for every push to `main` and
  every pull request. It starts running once it is on `main`. (@AbdLAzeem)
- `--host <addr>` for `build-floor.mjs --serve`. Passing a non-loopback address prints a note that
  the floor has no login. (@AbdLAzeem)
- Optional deterministic scanners in the review phase. `/sdlc-init` records any installed
  `semgrep`, `gitleaks` and `osv-scanner` (never installing one) with the exact SARIF-writing command
  in a `## Scanners` table of `project-conventions.md`. In the review phase — not at the
  implementation join — and only when the security lens runs that cycle, `sdlc-review-lead` runs each
  once after the build, with a time limit, into `08-review/cycle-<n>/scanners/`. The lead refuses a
  recorded command that is not one of those three tools, and refuses a `gitleaks` command without
  `--redact`, because the report lands in a committed workspace. The security lens must account for
  every high-level result and every secret, and may not treat an empty report as a clean bill. A
  scanner that cannot or may not run is recorded as `not run: <reason>` and named in `NOT verified`;
  it never fails a gate by itself. (@AbdLAzeem)
- `tests/validate.test.mjs` — tests for the validator itself, each breaking one thing in a copy of
  the tree and expecting that to be reported. (@AbdLAzeem)
- `scripts/validate.mjs` checks that init, the review lead and the security lens agree on scanners,
  that the lead enforces `--redact` where it executes the command, and that no documented gitleaks
  command omits it. (@AbdLAzeem)

### Changed

- `build-floor.mjs --serve` now listens on `127.0.0.1` by default instead of every interface. The
  floor shows feature titles, tasks and open questions with no authentication in front of it. To open
  it from a phone, pass `--host 0.0.0.0` on a network you trust. (@AbdLAzeem)

### Documentation

- Contributing now lists `npm run check` beside `claude plugin validate`, and `/sdlc-visualize`
  documents `--host` and the loopback default. (@AbdLAzeem)

### Known gaps found, not changed here

- `sdlc-business-analyst`, `sdlc-product-critic` and `sdlc-figma-designer` have desks in
  `build-floor.mjs` but none in `pipeline-floor.html`, so their runs appear on the floor as a
  reported gap instead of a desk. `scripts/validate.mjs` records this as a warning until the desks
  are drawn.
