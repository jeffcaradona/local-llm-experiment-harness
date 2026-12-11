# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed

- Generate test coverage with Node's built-in `node --test` coverage and lcov reporter instead of `npx c8`. The lcov output path consumed by Sonar (`coverage/lcov.info`) is unchanged. This removes c8, test-exclude, and foreground-child from the toolchain, closing the c8-to-cross-spawn dependency path noted in audit observation O01; cross-spawn remains only behind ESLint, locked at the patched 7.1.2. A new `coverage:html` script renders a browsable report from the lcov file via `@lcov-viewer/cli`.

### Fixed

- Validate experiment numeric configuration before provider discovery or artifact creation. Invalid run counts, thresholds, sweep values, token limits, seeds, and timeouts now fail as configuration errors. Condition summaries verify actual attempt counts and bounded pass rates while preserving valid sweep ordering, seed resets, and verdict semantics.