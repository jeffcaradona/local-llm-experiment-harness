## Plan: Validate F01 Numeric Configuration

Establish whether the F01 failures still reproduce on current HEAD, then define focused regression checks for rejecting invalid configuration before provider discovery or artifact creation. Preserve valid v2.5 experiment ordering, seed reset behavior, and pass verdicts; make no real model calls during validation.

**Steps**
1. Reproduce F01 against the current CLI using isolated subprocesses, temporary output directories, and the existing mock-provider preload. Cover zero, nonnumeric, fractional, and negative run counts; NaN/infinite/out-of-range thresholds; empty and malformed numeric sweep entries; nonfinite temperature/token/seed/timeout values; and the final generated seed overflowing the safe-integer range. Record exit status, diagnostic, artifact presence/completeness, attempted requests, and resulting matrix/pass-rate values. Include one valid control.
2. Lock the validation contract to the producer/consumer boundary before changing implementation: positive safe-integer runs; finite threshold in [0,1]; nonempty sweep lists with no blank or nonnumeric elements; target a safe integer >=0 (including supported target 0); maxTokens a positive safe integer; finite temperature; baseSeed a safe integer whose entire generated run range remains safe; timeout a positive integer in Node's supported timer range. Avoid imposing new provider-specific temperature limits absent a documented contract.
3. Add regression cases at the CLI/config boundary. Invalid values must produce a clear configuration error before model discovery, create no artifact, and make no provider request. Assert field-specific diagnostics for representative invalid cases, with table-driven coverage for the remaining domains. Use a valid config control to prove ordinary values still reach the mock provider.
4. Check summary invariants on valid controlled sweeps: each condition records exactly the configured number of rows; passCount is within [0,runs]; passRate is finite and in [0,1]; the threshold verdict and failingConditions agree. Include threshold boundaries 0 and 1 and preserve existing condition order and per-condition seed reset.
5. Run focused compatibility, runner, and workload tests, then the full deterministic suite and lint. Review generated test artifacts only in temporary directories; confirm retained results are untouched and no live provider was contacted.

**Relevant files**
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/greeting-harness-v2.5.mjs` — numeric environment/argument parsing, point to validate before source identity and `runExperiment`, and CLI error/exit behavior.
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/src/harness/runner.mjs` — direct run-count use, seed generation, threshold comparison, and matrix summary assembly; retain ordering/checkpoint semantics.
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/workloads/greeting/workload.mjs` — summary denominator and pass-rate computation.
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/src/analysis/result-records.mjs` — downstream accepted types/ranges to align with for target, maxTokens, run, seed, and temperature.
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/tests/greeting-compatibility.test.mjs` — existing real-CLI subprocess fixture and valid compatibility controls; primary home for invalid-configuration regression cases.
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/tests/support/mock-provider.mjs` — enforce/observe that invalid configs fail before any provider call.
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/tests/runner.test.mjs` and `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/tests/greeting-workload.test.mjs` — focused runner and summary-level coverage if needed.
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/.github/prompts/second-milestone.prompt.md` — maintain the existing harness-to-artifact-to-analysis/classifier boundary; do not broaden classifier scope.

**Verification**
1. Baseline reproductions must demonstrate the current defect signatures (false success/no attempts, fractional pass rates above 1, invalid thresholds escaping comparisons, or malformed values reaching the artifact/provider) or explicitly note any that no longer reproduce on HEAD.
2. After correction, run `node --test tests/greeting-compatibility.test.mjs tests/runner.test.mjs tests/greeting-workload.test.mjs`.
3. Run `npm test` and `npm run lint`.
4. Confirm invalid cases fail with configuration diagnostics, no artifact, and zero mock-provider calls; valid control and existing compatibility fixtures retain expected row order, seed reset, pass semantics, and threshold outcomes.

**Decisions**
- Scope covers F01 reproduction and regression acceptance, including numeric timeout validation because the audit identifies a nonnumeric timeout reaching provider behavior.
- Validation should happen before provider discovery/artifact creation; invalid configuration must not be represented as an experimental result.
- Keep temperature validation to finiteness unless a separate provider contract justifies additional bounds. Use the independent analysis consumer's established bounds where available.
- Exclude F02 provider response semantics, F03 discovery deadline policy except for asserting preflight ordering, F04-F06 classifier/analysis defects, and dependency/CI observations.
- Do not modify or relabel historical artifacts; valid experiment verdict semantics remain unchanged.
