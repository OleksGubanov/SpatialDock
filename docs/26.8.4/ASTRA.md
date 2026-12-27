# SpatialDock 26.8.4 — Final Interaction Fix

Base 26.8.3. Owner accepts the previous fixes; address only the following concrete feedback.

## H1 Restore usable dock size
Reproduce near-collapsed size after explicit restore, compare 26.8.2 and 26.8.3, establish actual cause before editing. Restore previous expanded extent when feasible, otherwise nearest feasible extent; when unknown choose a reasonable usable share of available space. Do not introduce a percentage preference. Respect constraints, locks, capabilities, collapsed neighbors, both axes and algorithms. Explicit restore must not immediately snap back to collapse. Preserve gesture reversal, history and preview/commit consistency.

## H2 Default collapse threshold
Default collapseSnapThreshold = 16 CSS px. Preserve explicitly saved values including zero. Keep zero behavior and SDK configurability.

## H3 Demo settings
Dismiss settings on outside click; internal interaction must not dismiss. Do not swallow the outside interaction. Demo only.

## H4 Controller shape
Use 3-slice-like geometry: preserve end-cap radius and slope, shrink central span, switch existing adaptive modes before content exceeds safe contour. Avoid intermediate circular silhouette; use the existing rounded shape language. When horizontal space cannot fit the minimum controller, use a feasible vertical side, retaining configured position separately and returning when feasible. Mirror for vertical constraints. Avoid orientation oscillation. Respect existing appearance settings, attached/detached contours and controls; no redesign or new preferences. Clamp only when physically unavoidable.

## H5 Content geometry
Reproduce inaccurate safe areas before editing. Use actual rendered controller and persistent hit geometry in local host coordinates, including mode/orientation transitions, preview, resize, nested workspaces, restore and undo. SafeRect and additional regions must be disjoint, within host, and not overlap occupied hit area. Keep existing F42 API, no parallel event system.

## Acceptance and delivery
Add actual browser regressions for each issue, all four sides, both axes and algorithms, saved threshold migration, continuous shrink/grow, controller interaction and safe-region hit tests. Preserve F01–F42, layout v2, public SDK and accepted merge/resize behavior. Full npm run verify, clean SDK install and ESM/CSS/TypeScript checks. Update SPEC, ACCEPTANCE, INTEGRATION, API and changelog as applicable. Build spatialdock-26.8.4.tgz and SpatialDock-26.8.4-demo.html, publish gh-pages, verify live site and successful CI. Work on main and gh-pages only, no history rewrite, new dependencies, unrelated refactor, npm publication, official release or GMS changes. Report actual causes, results, commits and limitations. Manual acceptance pending; then integrate GMS rather than continue standalone polish.
