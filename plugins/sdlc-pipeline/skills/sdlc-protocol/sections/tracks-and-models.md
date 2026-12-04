# Protocol — tracks and model policy

Loaded by the orchestrator only. Core protocol section 8.

## 8. Scaling to the change — do not pay standard cost for a trivial change

The full pipeline is built for a feature. Running all of it on a copy change wastes time and money
without buying quality. The orchestrator picks a `track` and records it in `state.json`:

| Track | Fits | Phases | Review lenses | Cycles | Runs | Workplan tasks |
|---|---|---|---|---|---|---|
| `trivial` | copy, config, a constant, a dependency bump | intake -> implement -> review -> release | correctness only | 1 | 12 | 1 |
| `small` | one contained change, no new surface or data | intake, product (stories only), test-plan, implement, review, qa | correctness + the one lens the change touches | 2 | 35 | 3 |
| `standard` | a normal feature | all phases | all five | 3 | 75 | 8 |
| `large` | new subsystem, migration, or auth/payment/data-model change | all phases | all five, plus a second security pass | 5 | 140 | 15 |

`Cycles` and `Runs` are `budget.cycles` and `budget.runs` in `state.json` (section 7a), and `runs`
is the one that binds — the largest cycle is cycle 1, so a cycle count never stopped anything.
Write both when you record the track, and re-write them when you re-track — a track that changed
and kept its old budget either escalates a cycle later for no reason or spends past a ceiling
nobody updated — and a re-track never writes a figure below what has already been spent (section
7a), nor above the one it already had. Each `Runs` figure is derived from per-cycle allowances
published in section 7a rather than asserted here, so it can be checked. A run is the expensive
unit in this pipeline, at roughly 200k tokens each: seventy-five of them on the standard track is a
deliberate ceiling, not a target to reach.

`Workplan tasks` is the architect's ceiling on the phase-7 decomposition, and it is a ceiling on
run count by another name — phase 7 launches one implementer per task, each re-reading the contract
and its neighboring code. In the one feature with a full log, 284 of 644 runs were implementers,
45% of every token spent. Over the ceiling, **merge tasks; never split to get under it.** It binds
the workplan **when it is written**: a decomposition that was legal under the track it was authored
on stays legal if a later re-track lowers the ceiling, because rewriting a workplan mid-feature
invalidates the `TASK` ids that `assignments.md`, the task records and every implementer bracket
refer to. The lower ceiling governs the next workplan, not the one in flight.

Three rules that keep this from becoming a quality hole:
- **Escalate freely, and downgrade only on evidence.** Any agent that finds the track too small for
  what it is seeing says so and the orchestrator re-tracks upward. Discovering a change touches
  auth means it was never `trivial`.
- **A cycle that found no blockers is evidence the track was too big.** When a cycle closes with
  zero `blocker` issues opened across review, QA, and UI QA **and** no investigation (`INV`)
  opened, the orchestrator drops the track one step for the remaining cycles, rewrites `budget`,
  and records `track_changed` with those two counts as the reason. This is the only downgrade, and
  it is never silent.

  **It cannot reach below `track_floor`** — the minimum recorded in `state.json` when the track was
  chosen: `small` normally, and `standard` where the hard rule below set it, because that rule
  applies to what the change *is*, which a clean cycle does not alter. Without the floor the
  downgrade quietly overrides the one rule this section calls unskippable: a feature that alters a
  payment path, set `standard` by the hard rule, would drop to `small` after one clean cycle and
  spend its remaining cycles reviewing a payment path with the correctness lens and one other —
  no security lens, no second security pass. A clean cycle is evidence the work is going well, never
  evidence the code stopped touching money.

  **The downgrade must not punish the cycle that earned it.** It fires exactly when a feature is
  going well, so writing the lower track's ceilings blindly can leave a budget under the spend
  already on the clock — an immediate escalation as the reward for a clean cycle. Apply section
  7a's clamped procedure: the lower track's figure, or, where that lands at or under `spend.runs`,
  `spend.runs` plus the lower track's published later-cycle allowance for the cycles that remain —
  and never above the budget the feature already had, since a downgrade that funds more than the
  track it came from is the pipeline awarding itself money. The in-flight workplan keeps the task
  ceiling it was authored under. What the
  downgrade always buys is the cheaper shape of the cycles that remain — fewer phases, fewer
  lenses, the producer defaults — which is the saving, not the smaller number.

  Those two counts, and not the `major` total, are the test because they are what the track was
  hedging against: a `blocker` is the correctness, security, contract, or data-integrity class the
  hard rule below exists to protect, and an `INV` means a cause nobody could see by reading. A
  cycle full of ordinary `major` findings and no blockers is a cycle that found maintenance work,
  which is not what `large` is for. A pipeline that only ratchets upward has no way to learn that a
  feature turned out to be ordinary — and on the hard rule's old reading, nearly every feature in a
  payments codebase started at `large`.
- **Security and data integrity never get skipped by track — but the rule narrows, it does not
  escalate everything.** A change that *defines or alters* an authorization check, a payment path,
  a migration, or the handling of personal data is `standard` at minimum regardless of diff size,
  and that minimum is written to `state.json` -> `track_floor` so the downgrade above cannot later
  undercut it.
  A change that merely *calls through* one of those paths without changing it is not: it keeps its
  own track and gets the security lens over the files it touched, which is what this rule was
  protecting. The distinction matters because in a payments codebase almost every file calls a
  payment path, and a rule that reads "touches" forces `large` onto every feature — which is what
  happened to both features with full logs, and `large` buys five cycles, 120 runs, a second
  security pass, and the stronger model for four producers. Record which reading you applied.

## 8a. Model policy — pay Opus for judgment, not for production

Track scales *how many* phases run. This scales *what each one costs*. The two are independent, and
the second is the larger lever: a standard-track feature run entirely on the strongest model spends
most of its budget on agents that were following a contract, not forming one.

The line is **whether the agent is forming a judgment nobody else will re-form.** An agent producing
an artifact that a second, independent agent then audits does not need to be the stronger model —
the audit is where the quality comes from, and that is the shape this pipeline is built in:

| Producer (cheaper) | Its independent auditor (stronger) |
|---|---|
| `sdlc-product-owner` writes the PRD and stories | `sdlc-product-critic`, `sdlc-business-analyst` |
| `sdlc-ux-designer` writes the specification | `sdlc-ux-auditor` |
| `sdlc-implementer` builds to `interfaces.md` and assigned `TC` ids | four review lenses, then QA |
| `sdlc-qa-functional` authors the plan | `sdlc-architect` and `sdlc-product-owner` review it |

So the defaults, which agent frontmatter already carries:

| Role | Default | Why |
|---|---|---|
| `sdlc-intake`, the three researchers, `sdlc-product-owner`, `sdlc-ux-designer`, `sdlc-figma-designer`, `sdlc-implementer`, `sdlc-qa-functional`, `sdlc-qa-ui` | `sonnet` | produce against a contract or a spec, and are audited |
| `sdlc-architect`, `sdlc-contract-steward`, `sdlc-debugger`, `sdlc-ux-auditor`, `sdlc-product-critic`, `sdlc-business-analyst`, the five review lenses, `sdlc-review-lead`, `sdlc-integration-qa`, `sdlc-release-gate` | `opus` | form the judgment, or are the last check before a gate |

**Two overrides the orchestrator applies, and no others:**

- **Down to `sonnet` for mechanical sub-steps**: the review lead's **verify** mode, and `sdlc-qa-ui`
  when it is only re-checking previously failed screens. Running commands and recording results is
  not judgment.
- **Up to `opus` on the `large` track for the producers whose artifact binds somebody else**:
  `sdlc-product-owner`, `sdlc-ux-designer`, `sdlc-qa-functional` in plan mode, and
  `sdlc-implementer`. A new subsystem, a migration, or an auth/payment/data-model change is where
  their judgment starts to matter, because the contract they are handed is itself new.

**The escalation used to cover every producer, and that was the most expensive line in this
protocol.** The two hard rules in section 8 put nearly every feature in a payments codebase on
`large`, so "up to `opus` for every producer on `large`" was not an exception to the defaults above
— it **was** the policy, and the table of defaults never applied to anything. The live run measured
on 2026-12-03 spent 4.76M tokens across 29 runs without writing a line of code, every one of them
on the stronger model.

So the escalation now stops at the line where it buys something. It does **not** apply to
`sdlc-intake`, the three researchers, or `sdlc-figma-designer`: their output is raw input somebody
else digests, or a mechanical export, and nothing downstream is built against it unexamined.

**Why the line sits there and not further down.** A cheaper producer does not fail quietly in this
pipeline — it gets audited, the auditors raise more findings, and *every answered finding is another
run of the producing agent* against the whole workspace, at around 130k tokens each. On the run
above the product owner had already run eight times and the architect six, in phase 0 to 6. Pushing
these four to `sonnet` would cut their first pass and buy back an unknown number of re-runs, so
the saving is unmeasured, not obviously positive — and the pipeline already records what would
settle it: `issue_opened` per phase, `gate_failed` count, `question_asked` count, and cycles to
release. Move the line down when a run has measured those, not before.

**Never downgrade an auditor.** The saving from a cheaper review lens is small and the cost is the
whole point of having the lens: it exists to find what a cheaper reading misses. If the budget is the
problem, drop the track, not the model — running fewer phases honestly beats running all of them
badly.
