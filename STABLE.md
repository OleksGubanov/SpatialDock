# Stable integration baseline

**SpatialDock 26.8.4 — owner accepted, 2026-12-27.**

All 15 items of the owner's manual acceptance checklist passed. The accepted implementation is commit `baa50b24d81683b4b13ec3b5059d466947878d99` (layout v2, SDK 26.8.4).

Demo: https://oleksgubanov.github.io/SpatialDock/

## Maintenance policy

Standalone feature development is frozen. Use this exact SDK version as the GMS integration baseline. Do not add features, redesign, refactor, or change accepted behavior without a concrete GMS integration requirement. Future changes must be coordinated with the GMS application and its engine, with targeted regression checks and explicit versioning. Keep the accepted baseline recoverable.

Manual standalone acceptance does not imply that real GMS integration has already been validated. This status marker changes documentation only; no release or npm publication is implied.
