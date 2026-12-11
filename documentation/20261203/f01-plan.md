## F01 Numeric Configuration Remediation Closeout

**Status: Cleared on 2026-12-10 in branch `audit/f01`.** This document records completion of the validation plan. The original audit finding remains accurate for its pinned source revision, but does not describe the current F01 behavior.

**Completed work**
1. Reproduced the reported CLI failures with the mock provider and temporary output directories. Zero runs completed with no attempts and exit status 0; 1.5 runs made two attempts and reported a 133.33% pass rate; a NaN threshold accepted a failed attempt and exited 0.
2. Implemented preflight validation for positive safe-integer run counts, finite thresholds in [0,1], nonempty numeric sweep lists, nonnegative safe-integer targets, finite temperatures, positive safe-integer token limits, the full generated seed range, and timeouts from 1 through 2,147,483,647 milliseconds.
3. Added regression tests requiring invalid CLI settings to fail before provider calls or artifact creation. Added direct-runner and workload tests for preflight checks and summary invariants.
4. Verified threshold endpoints, target zero, sweep order, seed reset, and existing word-count/truncation verdict behavior remain valid.
5. Ran focused and full deterministic checks. No real provider was contacted and no retained result artifact was changed.

**Relevant files**
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/greeting-harness-v2.5.mjs` — numeric environment/argument parsing, point to validate before source identity and `runExperiment`, and CLI error/exit behavior.
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/src/harness/runner.mjs` — direct run-count use, seed generation, threshold comparison, and matrix summary assembly; retain ordering/checkpoint semantics.
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/workloads/greeting/workload.mjs` — summary denominator and pass-rate computation.
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/src/analysis/result-records.mjs` — downstream accepted types/ranges to align with for target, maxTokens, run, seed, and temperature.
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/tests/greeting-compatibility.test.mjs` — existing real-CLI subprocess fixture and valid compatibility controls; primary home for invalid-configuration regression cases.
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/tests/support/mock-provider.mjs` — enforce/observe that invalid configs fail before any provider call.
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/tests/runner.test.mjs` and `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/tests/greeting-workload.test.mjs` — focused runner and summary-level coverage if needed.
- `e:/Users/jeffc/Source/Repos/GitHub/local-llm-experiment-harness/.github/prompts/second-milestone.prompt.md` — maintain the existing harness-to-artifact-to-analysis/classifier boundary; do not broaden classifier scope.

**Verification results**
- `node --test tests/greeting-compatibility.test.mjs tests/runner.test.mjs tests/greeting-workload.test.mjs`: 19 passed.
- `npm test`: 53 passed, 0 failed, 0 skipped.
- `npm run lint`: passed.
- `git diff --check`: passed.
- Local LCOV comparison: 104 of 106 added executable production lines covered (98.11%). The two uncovered lines are the defensive pass-rate rejection after row count and verdict validation.

**Decisions**
- Scope covers F01 reproduction and regression acceptance, including numeric timeout validation because the audit identifies a nonnumeric timeout reaching provider behavior.
- Validation should happen before provider discovery/artifact creation; invalid configuration must not be represented as an experimental result.
- Keep temperature validation to finiteness unless a separate provider contract justifies additional bounds. Use the independent analysis consumer's established bounds where available.
- Exclude F02 provider response semantics, F03 discovery deadline policy except for asserting preflight ordering, F04-F06 classifier/analysis defects, and dependency/CI observations.
- Do not modify or relabel historical artifacts; valid experiment verdict semantics remain unchanged.
