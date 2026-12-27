# SpatialDock 26.8.2 — Geometry Hotfix

Base 26.8.1; main and gh-pages only. Owner accepts other 26.8.1 behavior. No GMS changes, new dependencies, unrelated refactoring, npm publication or GitHub Release.

## H1 — Directional Proportional resize
When dragging left/right/top/bottom boundary of an area, keep its opposite boundary fixed for both signs of displacement. Preserve orthogonal coordinates. Redistribute pressure only along the affected neighboring chain on the active axis, respecting minimums, locks, collapsed strips and host capabilities. Clamp or reject impossible geometry rather than moving the opposite boundary. Use stable gesture baseline; monotonic pointer motion must not cause reverse jumps; return to origin restores geometry. Preserve Sequential behavior, modifier switching, snapping, cancellation, undo/redo and layout v2. Reproduce before editing; inspect pressure.ts and gesture routing rather than assuming cause.

## H2 — Merge regression
Owner reports dragging one dock onto another now collapses target instead of merging. Reproduce exact center-drop gesture in 26.8.0 and 26.8.1; determine actual cause, restore intended 26.8.0 merge semantics, preserve contents and preview/commit consistency. Check expanded and collapsed targets where operation is supported, both algorithms, cancellation and undo/redo. Do not substitute swap or collapse for merge. Add browser regression reproducing actual pointer gesture.

## Acceptance
- H1: all four boundaries, both signs, both axes, mirrored layouts, T/X junctions, collapsed neighbors, constraints, reversal, Shift, cancel, commit, undo/redo; assert opposite boundary unchanged and no reverse movement during monotonic input.
- H2: actual merge gesture and result, no unintended collapse, no content loss, preview equals commit.
- Preserve F01–F40 and 26.8.1 visual/settings improvements. No visual changes in this hotfix; minor radius preference deferred.
- Full npm run verify, TypeScript, browser checks, clean SDK install and ESM/CSS imports.
- Update changelog and acceptance with actual results; bump to 26.8.2, build spatialdock-26.8.2.tgz and SpatialDock-26.8.2-demo.html, publish gh-pages and verify live site. Report commits, CI and remaining limitations. Manual owner acceptance pending.
