# Protocol — termination criteria

Loaded by `sdlc-release-gate` and the orchestrator. Core protocol section 7a.

## 7a. The cycle, and when the work is done

A **cycle** is one pass of implement -> review -> QA -> UI QA. Findings at `blocker` or `major`
become issues; `minor` and `nit` findings do not (protocol section 4). The orchestrator opens cycle
`n+1` when one of those gates failed, resetting only the gates the change actually invalidated.

The feature reaches `ready_to_ship` only when **all** of these hold. Each needs a file that proves
it — "probably fine" is a fail:

1. Zero `open` or `fixing` issues at `blocker` or `major`.
2. `review`, `qa`, and `ui-qa` are each `passed`, or `skipped` with a reason the **track** justifies.
   **A pass carries forward while it still describes the tree.** A sign-off is **live** when no file
   in its `commit_or_files` scope has changed since it was written, and **stale** the moment one
   has. The test is mechanical: `git diff --name-only <that sign-off's sha> HEAD` intersected with
   its scope — empty means live. **Fail closed.** A sign-off carrying no sha where the project has
   a repo, or a scope you cannot resolve to real paths, is stale: it may be fine, but nothing on
   disk says so, and a pass nobody can re-test is the kind of green light this gate exists to
   refuse. A stale pass fails until that gate re-runs over the change; a live one from cycle 1 is
   worth exactly as much in cycle 3. Compare the scope, not the cycle number: re-running a gate
   across code nothing touched costs a full phase and buys nothing, and a skip justified by
   expedience rather than the track is still a fail.
3. Every story in `02-product/backlog.md` maps to at least one verified QA result — unless the track
   declared no test plan, which must be recorded.
4. Every `blocking: true` bus message is `answered`.
5. **`minor` and `nit` findings never block ship, and never open a cycle.** They are carried as the
   aggregate line each reviewer wrote, totalled in `state.json`, and reproduced in the release
   record so nobody has to go hunting for them. No ids, no triage, no fix loop. A reviewer may still
   fix a mechanical one inline under section 7; what it may not do is make the feature wait on it.
6. Every fixed `blocker`/`major` has a named regression test, and every one that needed a debugger
   has a linked `INV` with a proven root cause.
7. No issue sits in `investigating` or `fixing`.
8. `06-test-plan/plan.md` holds no case still `planned` or `implemented` — those mean the suite was
   never fully run.
9. Nobody signed off on work they authored beyond mechanical fixes.
10. If `design_version` is set, no live `review`, `qa`, or `ui-qa` pass predates the publish of that
   version, and the implementation was built against it rather than a superseded one.

## 7b. The budget — what a feature is allowed to spend

An unbounded pipeline is not a careful one; it is one that cannot say what a verdict cost. So
`state.json` carries a `budget`, written at setup and never raised silently:

```json
"budget": { "cycles": 3, "runs": 75, "tokens": 15000000 },
"spend":  { "cycles": 2, "runs": 41, "tokens": 7980000 }
```

- **`cycles`** comes from the track: `trivial` 1, `small` 2, `standard` 3, `large` 5. This replaces
  `max_cycles`, which said the same thing without saying what it was for.
- **`runs`** is **derived, never asserted**, from two allowances the track publishes:

  | Track | Cycle 1 allowance | Each later cycle | Cycles | `budget.runs` |
  |---|---|---|---|---|
  | `trivial` | 12 | — | 1 | 12 |
  | `small` | 25 | 10 | 2 | 35 |
  | `standard` | 42 | 16 | 3 | 75 |
  | `large` | 50 | 22 | 5 | 140 |

  `budget.runs` is the cycle-1 allowance plus the later-cycle allowance for every cycle after the
  first, rounded up. **It is the ceiling that actually binds.** An agent run is the unit this
  pipeline spends in — one agent reading its inputs, working, and writing its artifacts — and it
  costs around 200k tokens whatever it was launched for. A cycle budget cannot bound that, because
  the largest cycle is cycle 1: in the one feature with a full log, cycle 1 alone was 183 of 644
  runs, and `cycles` was never reached in a way that stopped anything.

  **Both allowances cover the phases *and* the loops the protocol obliges**, which is why they are
  published rather than left to each reader's arithmetic: a ceiling that funds only the happy path
  escalates every feature that finds one defect, which is every feature, and an allowance each
  agent estimates for itself is a ceiling nobody can reproduce. `standard`'s 42 is 34 for the happy
  path of cycle 1 — intake, three researchers, product with its two critics, design, figma, audit,
  architecture, the four-run test-plan loop, eight implementers, the seven-run review fan-out, QA,
  UI QA, release — plus **two** rounds of the phase-8 inner fix loop at four runs each (a fixer,
  verify-fast, the re-run lens, verify-slow), because that is how many rounds the fix loop permits.
  Its 16 is a later cycle's implementers, review, QA and release with one fix round. `trivial`'s 12
  is 6 phases and both permitted fix rounds. Fund the loops a track is allowed to run, or the
  ceiling escalates features for using the pipeline as specified.

  **Where a cycle-1 allowance is exceeded, that is a diagnosis, not just a cost.** These figures
  assume the bus rules in protocol section 5 hold. The live run that motivated them spent 29 runs
  reaching phase 7 against an allowance of about 18, and 16 of those were re-launches answering one
  question each. A phase-6 boundary already past its allowance means the batching is not working —
  say that, rather than only reporting the number.
- **`tokens`** is the run ceiling priced at the measured ~200k per run: `trivial` 2.4M, `small` 7M,
  `standard` 15M, `large` 28M. A project may set its own figure instead, and `null` means somebody
  deliberately removed the ceiling — then spend is still reported, just without a verdict. Leaving
  it `null` by default was the hole this fills: a budget nobody wrote is a budget nobody can exceed.
- **`spend`** is the truth from the log: cycles closed, `run_complete` events counted, and the sum
  of every `run_usage.tokens` (protocol section 3). Runs that reported no usage still count as runs
  and are excluded from the token sum, which the report must say, because a spend figure missing
  half its runs reads as a low one. **`spend.runs` is therefore the honest number even when token
  reporting is patchy** — which is exactly why the run ceiling, not the token one, is the limit that
  escalates.

The release gate reports spend against budget in every cycle decision, whether or not it matters to
that decision, and **the orchestrator reports it at every phase boundary** — a ceiling a human
learns about when it is hit was never a ceiling. At 80% of the run budget, say so plainly and say
what is left to run; a feature that will not fit is better known at phase 7 than at cycle 3.

**A budget is spent against what remains, not against a line.** Two rules follow from that, and
without them the ceiling fires on runs that are doing nothing wrong:

- **Compare the remaining budget with the work you are about to launch, not with one run.** Parallel
  groups go out in a single message — up to a track's whole task ceiling at once — so a check that
  asks "may I launch the next agent" lets a fan-out land well past the ceiling before the next
  boundary notices. Count the group. If `budget.runs - spend.runs` does not cover it, do not launch
  a partial group and hope: say what the phase needs, what is left, and escalate.
- **A re-track is clamped at both ends: never below the odometer, never above the ceiling it
  already had.** When the new track's figure is below `spend`, that figure is not a budget, it is
  an instant escalation for a feature whose only sin was going well — section 8's downgrade fires
  precisely on a clean cycle. But a lower bound alone lets the pipeline raise its own budget, which
  is the one thing it may never do. So on any re-track, in this order:

  1. Take the new track's `budget.runs`. On a re-track **upward** that is the figure, and writing
     it is not the pipeline awarding itself anything: it is the published cost of the track the
     evidence just put the feature on, and a track that escalated while keeping the old budget
     escalates to a human a cycle later for no reason (section 8).
  2. **Where it would land at or under the odometer**, write instead `spend.runs + (the new
     track's later-cycle allowance × cycles remaining)` — the allowance is published in the table
     above, so this is arithmetic, not an estimate anyone invents.
  3. **Never write more than the budget the feature already had, except in step 1's upward case.**
     A downgrade that funds *more* than the track it came from is the pipeline giving itself money,
     which is the one thing it may never do. If the held budget is itself already at or under
     `spend.runs`, nothing is left to fund any track: keep it, say so, and escalate.

  So the written figure is always a published track figure or a value between the two, never above
  both. Record every figure you considered and which one was written. A ceiling that moves down past
  the odometer teaches whoever is watching to ignore escalations, and then the real one is ignored
  too; a ceiling that drifts up teaches them it was never a ceiling at all.

**Escalation instead of spinning.** If `spend.cycles >= budget.cycles`, or `spend.runs >=
budget.runs`, or a token budget is set and exhausted, or the same issue has reopened in three
cycles, or a contradiction exists that only a human can resolve — conflicting requirements, an
assumption proven wrong, scope unreachable under the constraints — do not open another cycle, and
do not launch another agent. Set `status: blocked`, append `escalated`, and write
`history/ESCALATION.md`: what keeps failing, the root cause as best it is known, what the run has
spent against each ceiling, and two or three concrete options with their trade-offs. Raising a
budget is a legitimate option for a human to choose; it is never one the pipeline takes for itself.

**The run ceiling binds mid-phase, which the cycle ceiling never did.** Hitting it inside phase 7
or phase 8 means stopping with work unfinished — so stop there rather than finishing the phase
"since we are nearly done". Write what the launched agents returned, name what never ran, and
escalate. An honest half-built feature with a stated cost is a result a human can act on; the same
feature at four times the budget is not.

**Record the stop, or the next session will undo it.** A deliberate mid-phase stop leaves exactly
what an interrupted run leaves — unpaired `phase_start` events for agents that never returned, and
artifacts still carrying `status: partial` — which is section 3a's signature for a crash. Left
unmarked, the next `/sdlc` sends the feature to `/sdlc-resume`, which quarantines the partial work
and **re-runs it against an exhausted budget**: the escalation spends the money it stopped to save.
So when you stop for budget, in this order: let any agent still running finish and bracket itself,
append `escalated` with `"reason": "budget"`, naming every run you did not launch and every
unpaired bracket the stop produced, and set `status: blocked`.

**Count what the stop abandoned, or the escalation understates itself.** `spend.runs` counts
`run_complete`, so a run launched and abandoned contributes nothing to it, and its tokens never
reach `spend.tokens` because no usage was ever reported for it. The figure a human reads while
deciding whether to raise the budget would then be short by exactly the runs the stop threw away —
in the one place the number decides something. So the escalation carries `abandoned_runs`: the
count of launched-but-unreturned runs, stated separately from `spend.runs` and never folded into
it. The same honesty the paragraph above demands of a token sum missing its runs. `/sdlc-resume` reads that event as a
decision rather than damage (`sections/resume.md`), and a human raising the budget is what restarts
the phase.

Never pass a gate to end a loop. A pipeline that is honestly stuck is a useful result; a green light
nobody earned is the expensive failure. **And never open a cycle for findings criterion 5 says do
not block** — a cycle spent closing nits is the same waste wearing a diligent face.
