# Protocol — the test plan

Loaded by QA, the architect, the product owner, implementers, and the tests lens. Core protocol section 4a.

## 4a. The test plan — a contract written before the code

`06-test-plan/plan.md` specifies the tests **before** implementation, authored by QA independently,
reviewed by the architect (technical gaps, wrong levels) and the product owner (uncovered criteria,
wrong expectations). Only an `approved` plan unlocks implementation. An implementer deriving its own
cases tests what it built rather than what was asked.

Header: `status: draft | in_review | approved | amended`, `cycle_approved`, `cases`.
One row per case:

| id | story | ac | level | type | owner | expected | test_file | status |
|---|---|---|---|---|---|---|---|---|
| TC-014 | STORY-003 | AC-2 | unit | negative | backend | single non-enumerating error, field cleared | — | planned |

`level`: `unit` | `integration` | `e2e` | `manual` (manual needs a stated reason).
`type`: `happy` | `boundary` | `negative` | `error` | `concurrency` | `security` | `performance` |
`a11y` | `regression`. `owner`: the implementer role, or `qa`.
`status`: `planned` -> `implemented` -> `passing` | `failing` | `not_run` | `withdrawn`.

Implementers fill `test_file` with `path::test name` and reference the `TC` id in the test so
traceability survives refactors. An implementer who thinks a case is wrong buses QA — never
silently drops it or weakens its assertion.

**Amendment, never quiet editing.** New cases are appended with a reason, the header goes to
`amended`, and a `test_plan_amended` event is logged. Cases are never deleted; an invalid one is
`withdrawn` with a rationale. The authoring checklist lives in `sdlc-qa-functional`.

**One amendment pass per cycle, carrying every change that cycle found.** Each amendment is a QA
run against the whole plan, and the plan is the largest artifact in the workspace — 29,621 words in
the run measured on 2026-12-03, where plan work was 19% of all tokens across 84 QA runs and 72
amendments. So collect what the cycle turned up and apply it in one pass at the point the cycle
needs the plan again; do not amend per finding as findings arrive. The exception is an amendment
that **unblocks work waiting on it** — a case an implementer cannot build against — which is
applied when it arrives, with the reason recorded.
