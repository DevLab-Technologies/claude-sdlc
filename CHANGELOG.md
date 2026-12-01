# Changelog

All notable changes to this project are recorded here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/). No version number is assigned yet:
entries collect under **Unreleased** until a release is cut.

## [Unreleased]

### Added

- `scripts/validate.mjs` — structural checks that `claude plugin validate` does not make: manifests,
  agent and command frontmatter, protocol section files, `${CLAUDE_PLUGIN_ROOT}` paths, the agent
  roster held in `build-floor.mjs` and `pipeline-floor.html`, the event vocabulary, relative links,
  and names the protocol has retired. Run it with `npm run validate`. (@AbdLAzeem)
- `tests/build-floor.test.mjs` — twelve behaviour tests that drive `build-floor.mjs` over fixture
  workspaces: run pairing, interrupted runs, parallel wall-clock versus sum-time, token attribution,
  prototype-key agent ids, corrupt log lines, blocking questions, and the command-line flags. Run
  them with `npm test`. (@AbdLAzeem)
- `.github/workflows/ci.yml` — runs both checks on Node 18, 20 and 22 for every push to `main` and
  every pull request. (@AbdLAzeem)
- `--host <addr>` for `build-floor.mjs --serve`, so the floor can be kept on this machine with
  `--host 127.0.0.1`. The default is unchanged: every interface, so a phone on the same network can
  open it. Serving without `--host` now prints a one-line note saying so. (@AbdLAzeem)

- Optional deterministic scanners in the review phase. `/sdlc-init` records any installed
  `semgrep`, `gitleaks` and `osv-scanner` (never installing one) with the exact SARIF-writing command
  in a `## Scanners` table of `project-conventions.md`. `sdlc-review-lead` runs each once in
  verify-fast, after the build, with a time limit, into `08-review/cycle-<n>/scanners/`. The security
  lens must account for every high-level result and every secret, and may not treat an empty report
  as a clean bill. A scanner that cannot run is recorded as `not run` and named in `NOT verified`; it
  never fails a gate by itself. `gitleaks` must run with `--redact`, since its report lands in a
  committed workspace. (@AbdLAzeem)
- `tests/validate.test.mjs` — nine tests for the validator itself, each breaking one thing in a copy
  of the tree and expecting that to be reported. (@AbdLAzeem)
- `scripts/validate.mjs` now checks that init, the review lead and the security lens agree on
  scanners, and that no gitleaks command omits `--redact`. (@AbdLAzeem)

### Fixed

- `README.md` and `docs/sdlc/README.md` named `max_cycles` in five places. The protocol replaced it
  with `budget.cycles` (section 7b), so those instructions pointed at a field that does not exist.
  (@AbdLAzeem)

### Documentation

- Contributing now lists `npm run check` beside `claude plugin validate`, and `/sdlc-visualize`
  documents `--host`. (@AbdLAzeem)

### Known gaps found, not changed here

- `sdlc-business-analyst`, `sdlc-product-critic` and `sdlc-figma-designer` have desks in
  `build-floor.mjs` but none in `pipeline-floor.html`, so their runs appear on the floor as a
  reported gap instead of a desk. `scripts/validate.mjs` records this as a warning until the desks
  are drawn.
