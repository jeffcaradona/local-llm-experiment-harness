# F02 Provider Response Contract Remediation Plan

**Status: Planned.** Addresses audit finding [F02](20261203-audit.md) — malformed provider responses cross into evaluation without a valid response contract. F01 is complete (see [f01-plan.md](./f01-plan.md)); this plan is the next stage of the "make experimental conclusions valid" remediation sequence.

## Problem

At the audited revision (still current for this finding):

1. `src/harness/provider.mjs` (`callModel`) parses the HTTP 200 JSON body and normalizes it with permissive defaults: a missing `choices[0].message.content` becomes `''`, and `reasoning` is retained without a type check.
2. `src/harness/runner.mjs` (`executeAttempt`) evaluates any returned response object outside the recoverable provider-error boundary; only thrown provider errors become `provider_error` rows.
3. `workloads/greeting/workload.mjs` (`evaluate`) assumes `text` and `reasoning` are strings.

Two demonstrated consequences:

- **Mislabeled outcomes.** An empty JSON object (`{}`) is accepted as an empty completion. For target 2 it is recorded as `word_count_mismatch`; for target 0 it becomes a *passing* attempt. Absent response structure and legitimate empty text are indistinguishable in the saved artifact.
- **Lost evidence.** A valid-content response with an object-valued `reasoning` field throws "trim is not a function" inside workload evaluation. The CLI exits 2; the received response and its timing are never persisted as an attempt, and the remaining sweep is abandoned.

These are inherited, test-protected semantics (`tests/provider.test.mjs` "missing response fields retain v2.5 defaults"; `tests/greeting-compatibility.test.mjs` "evaluation failures are fatal"). Changing them is a deliberate compatibility decision that must be versioned and explained, not a silent refactor.

## Goals

1. Validate the recognized non-streaming chat-completion envelope and the types the workload consumes (`text`, `reasoning`, `finishReason`) **inside the provider boundary**, before evaluation.
2. Distinguish legitimate empty/refusal responses (explicit `content: ''`) from missing or malformed structure.
3. Record invalid external data as a clear, recoverable provider/protocol failure row — preserving the attempt observation and elapsed time — while keeping genuine workload-code and persistence errors fatal.
4. Preserve historical word-count and truncation verdict semantics for valid responses. Do not retroactively relabel old artifacts; retained results stay byte-identical and remain readable by the analysis consumer.

## Non-goals (explicitly deferred)

- Malformed telemetry/usage validation — audit observation O02; the producer/consumer telemetry rejection policy is documented separately and out of F02 scope.
- F03 discovery timeout policy, F04–F05 classifier numerics, F06 analysis pass/error contradiction.
- Retry logic, streaming support, multi-choice handling, or any provider-abstraction framework.
- Sparse-array acceptance in `requireNonemptyArray` — a configuration-validation gap for direct runner callers, backlogged in [ISSUES.md](../../ISSUES.md), not a response-contract concern.

## Response contract

Within `callModel`, after `res.json()` succeeds, the parsed body must satisfy:

| Field | Requirement | On violation |
| --- | --- | --- |
| body | a plain object | invalid response |
| `choices` | an array with at least one entry | invalid response |
| `choices[0]` | a plain object | invalid response |
| `choices[0].message` | a plain object | invalid response |
| `message.content` | a string (empty string allowed — legitimate empty/refusal text) | invalid response |
| `message.reasoning` | a string, `null`, or absent (normalize absent to `null`) | invalid response |
| `choices[0].finish_reason` | a string, `null`, or absent (normalize absent to `null`) | invalid response |
| `usage` and token details | unvalidated passthrough, unchanged (O02 scope) | n/a |

Behavioral consequences of the contract:

- `content: ''` evaluates normally: `wordCount 0`, `word_count_mismatch` for nonzero targets, and a legitimate pass for target 0. This preserves the current target-0 semantics for *genuinely empty* text.
- A missing/`null` content, missing `message`, missing/empty `choices`, or `{}` body is **no longer** coerced to an empty completion. This is the deliberate break from the v2.5 default-to-`''` behavior and the headline compatibility change.
- Extra choices beyond the first, and extra fields anywhere, remain ignored (first-choice normalization is unchanged).

## Failure classification

| Class | Example | Handling | Row shape |
| --- | --- | --- | --- |
| Transport/HTTP error | network failure, HTTP 500, timeout | existing: thrown, caught in `callModelAttempt` | `pass:false`, `failureReason:'provider_error'`, `error` message |
| Invalid response structure | `{}`, missing choices, non-string content, object reasoning | **new**: thrown from `callModel` as `Invalid provider response: <field path> must be <expectation> (got <JS type>)`, caught in `callModelAttempt` | same recoverable shape as above |
| Valid response, legitimate empty text | `content: ''` | evaluated normally | existing verdict semantics |
| Workload-code defect | `evaluate` throws on a *contract-valid* response | fatal (outside the catch), exit 2 | no row; checkpoint already persisted prior attempts |
| Persistence failure | artifact write error | fatal, unchanged | n/a |

**Decision D1 — failure reason value (recommended: reuse `provider_error`).** Invalid-structure rows reuse `failureReason:'provider_error'` with a descriptive `error` string prefixed `Invalid provider response:`. Rationale: `src/analysis/result-records.mjs` already derives/accepts exactly `provider_error` for failing rows carrying a non-null error, so no analysis-consumer change is required and new artifacts remain valid under the existing reader. The error-message prefix preserves the distinction for later analysis. *Alternative:* a dedicated `invalid_provider_response` reason, which would require a coordinated `result-records.mjs` contract change plus analysis/classifier test updates — rejected as a larger blast radius for no additional retained information.

**Decision D2 — raw body persistence (recommended: message only).** Do not persist the raw malformed body in the artifact. The error message carries the failing field path and observed type; unbounded raw bodies risk artifact bloat and encode no defined telemetry. If diagnosis later needs more, a bounded snippet can be added as a separate decision.

**Decision D3 — versioned explanation.** Harness identity string `greeting-harness-v2.5` is unchanged (the analysis consumer requires it, and valid-response semantics are preserved). The behavioral change is recorded in `CHANGELOG.md` under Unreleased → Fixed, and `sourceHashes`/`harnessHash` in new artifacts change automatically via the existing source-identity mechanism, distinguishing pre/post-contract runs. Note in `notes/lab-notebook.md` that artifacts produced before this change may contain mislabeled `word_count_mismatch`/pass rows for structurally absent responses; historical files are not relabeled.

## Implementation steps

1. **Provider validation** — `src/harness/provider.mjs`:
   - Add a small internal validator invoked in `callModel` between `res.json()` and normalization, implementing the contract table above and throwing `Error('Invalid provider response: …')` with field path and observed type. No new dependencies; keep it a plain function, junior-readable.
   - Remove the `?? ''` / unchecked `reasoning` defaults for the validated fields; keep `trim()` of content and the usage passthrough exactly as-is.
   - `callModelAttempt` needs no change: thrown contract errors already become `{ error, elapsedMs }`.
2. **Runner** — `src/harness/runner.mjs`: no behavior change required. The existing recoverable branch already produces the `provider_error` row shape and persists it before the next attempt, which is what restores the "preserve a useful failure observation" requirement.
3. **Workload** — `workloads/greeting/workload.mjs`: no change. `evaluate` now receives contract-valid strings; its internal assumptions become enforced preconditions rather than hidden ones. (Do not add defensive re-validation there — the boundary owns the contract.)
4. **Mock provider** — `tests/support/mock-provider.mjs`: extend scenarios to serve the new fixtures (empty object already exists via `mixed` seed 8; add explicit legitimate-empty-content and invalid-structure variants as needed by the tests below).
5. **CHANGELOG.md** — Unreleased → Fixed entry describing the contract, the recoverable classification of invalid structure, and the deliberate departure from the v2.5 empty-string default.
6. **Lab notebook** — short interpretation note per D3 (human interpretation belongs in `notes/`).

## Test plan

Regression cases required by the audit's acceptance criteria: the empty object, missing choices, invalid content/reasoning types, and legitimate empty text.

**`tests/provider.test.mjs`**
- Replace "missing response fields retain v2.5 defaults" with a rejection table: `{}`, `{ choices: [] }`, `choices` non-array, `choices[0]` non-object, missing `message`, `content` missing / `null` / object / number / array, `reasoning` object/number, `finish_reason` number. Each rejects with `/Invalid provider response: <field>/` and each message names the field path.
- Positive cases: explicit `content: ''` returns `text: ''`; absent `reasoning`/`finish_reason` normalize to `null`; existing valid first-choice normalization and request-option assertions unchanged.
- `callModelAttempt` case: a contract violation returns `{ error, elapsedMs }` with timing covering body read + validation (extend the existing fake-clock test with a `contract` scenario).

**`tests/greeting-compatibility.test.mjs`** (real CLI + mock provider)
- Update the `mixed` scenario expectations: the seed-8 `{}` response becomes a recoverable row — `pass:false`, `failureReason:'provider_error'`, `error` matching `/Invalid provider response/`, `text`/`wordCount` absent-or-null rather than `''`/0 — and the sweep still completes with exit 0/1 per threshold. Matrix counts adjust accordingly.
- Add a legitimate-empty-text scenario: `content: ''` with target 2 → `word_count_mismatch`; with target 0 → pass. This pins the empty-vs-missing distinction end to end.
- Rewrite "evaluation failures are fatal and do not become provider-error rows": object-valued `reasoning` now yields a recorded invalid-response row, a completed artifact, and a continuing sweep (deliberate, versioned semantics change).

**`tests/runner.test.mjs`**
- Genuine workload-code errors remain fatal: a stub workload whose `evaluate` throws on a contract-valid response must reject `runExperiment`, leaving the incomplete checkpoint with previously persisted rows intact.

**`tests/analysis.test.mjs`** (confirm, add only if missing)
- An artifact containing an invalid-response row (`pass:false`, `provider_error`, non-null `Invalid provider response: …` error) passes `extractRecords` unchanged — guards D1's compatibility claim.

## Acceptance criteria

1. Every invalid-structure fixture produces a persisted, recoverable attempt row with elapsed time and a field-specific error; the sweep continues and the CLI exits 0/1 by threshold, never 2, for provider-caused data.
2. `{}` for target 0 no longer passes; `content: ''` for target 0 still passes.
3. Workload-code and persistence failures still exit 2 without fabricating rows.
4. Valid responses, sweep order, seed resets, checkpoint-before-next-call behavior, word-count and truncation semantics are byte-for-byte unchanged in report structure.
5. New artifacts validate under the existing `src/analysis/result-records.mjs` without consumer changes; retained historical artifacts are untouched and still validate.

## Verification

- `node --test tests/provider.test.mjs tests/greeting-compatibility.test.mjs tests/runner.test.mjs` (focused), then `npm test` (full), `npm run lint`, `git diff --check`.
- Confirm no file under `results/` changes (`git status results/`).
- Mock provider and temporary output directories only; no real model calls.
- Run the project security scan over the modified first-party code and address any findings before closeout.

## Relevant files

- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/src/harness/provider.mjs` — contract validation site; keep timing/recoverable-error boundary comment accurate.
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/src/harness/runner.mjs` — recoverable `provider_error` row shape; no intended change, verify ordering/checkpoint semantics.
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/workloads/greeting/workload.mjs` — consumer of the contract; unchanged.
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/src/analysis/result-records.mjs` — downstream reason/error contract that D1 aligns with; unchanged under the recommendation.
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/tests/provider.test.mjs` — primary home for contract rejection/acceptance cases; existing defaults test is deliberately replaced.
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/tests/greeting-compatibility.test.mjs` and `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/tests/support/mock-provider.mjs` — end-to-end CLI fixtures; `mixed` and `evaluation-error` scenarios change semantics deliberately.
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/tests/runner.test.mjs` — fatal workload-defect coverage.
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/CHANGELOG.md` and `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/notes/lab-notebook.md` — versioned explanation of the compatibility decision.
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/.github/prompts/second-milestone.prompt.md` — maintain the harness→artifact→analysis boundary; no classifier scope expansion.

## Closeout

On completion, update this document to a closeout record (as with F01) and add a post-audit disposition note for F02 in [20261203-audit.md](./20261203-audit.md) without revising the historical evidence.
