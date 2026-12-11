# ISSUES

Working backlog for this repository.

## Reject sparse arrays in nonempty array validation

**Source:** review comment on the F01 configuration-validation work (2026-12-10). **Severity:** low — unreachable from the CLI, affects direct `runExperiment` callers only. **Status:** backlog.

`requireNonemptyArray` in `src/harness/runner.mjs` accepts sparse arrays: `length > 0` is the only structural check, and the later `forEach` element validations (runner `temperatures`/`maxTokensList`, greeting workload `targets`) skip holes. A direct caller passing `new Array(1)` for any sweep list therefore passes validation, reaches `experimentConditions` (whose `for...of` yields `undefined` for holes), and sends requests with `temperature`/`max_tokens` dropped by JSON serialization. The provider silently defaults those settings, and the artifact records `null` dimensions that only fail later at the analysis consumer — violating the F01 guarantee that invalid configuration fails before provider calls or artifact creation. The CLI cannot produce this input (comma-split env parsing yields dense arrays).

**Planned fix:** reject holes and explicit `undefined` entries centrally in `requireNonemptyArray` with an index-based loop (index loops read holes as `undefined`, unlike `forEach`/`every`), reporting the failing index in the existing `Invalid configuration:` format. All three lists flow through it before the workload hook, so the workload needs no change. Add a direct-runner regression test in `tests/runner.test.mjs` asserting `new Array(1)` for each list rejects before any provider call or artifact write. Out of scope for F02 (see `documentation/20261203/f02-plan.md`).