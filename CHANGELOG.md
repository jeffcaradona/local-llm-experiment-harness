# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Fixed

- Validate experiment numeric configuration before provider discovery or artifact creation. Invalid run counts, thresholds, sweep values, token limits, seeds, and timeouts now fail as configuration errors. Condition summaries verify actual attempt counts and bounded pass rates while preserving valid sweep ordering, seed resets, and verdict semantics.