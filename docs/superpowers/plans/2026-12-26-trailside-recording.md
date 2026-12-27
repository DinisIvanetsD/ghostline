# Trailside Recording Implementation Plan

**Goal:** Make Ghostline usable at the trail: one-tap recording, instant result, next goal, compact phone UI.
**Architecture:** A pure reducer (`src/lib/liveRun.ts`) turns GPS fixes into a gated run; the full-screen recorder and crash recovery both use it. Results and goals are derived from existing analysis functions.
**Spec:** `docs/superpowers/specs/2026-12-26-trailside-recording-design.md`

**Constraints:** pt-PT copy; existing tokens and visual style; no new dependencies; raw points retained.

**Review focus (each has a test):** waiting at the start; walking up past the start; aborted start then restart; interrupted recording not overwritten; several runs on the same day ordered by time.

- [x] 1. `npm audit fix`; expect 0 vulnerabilities.
- [x] 2. `liveRun.ts`: `createGates(trail)`, `advance(state, point, gates)`, `startNow(state)`, `runPoints(state)`, `matchLiveRun(points, trails)`. Tests: `liveRun.test.ts`.
- [x] 3. `newestFirst(runs)` in `analysis.ts`; `nextGoal(insights)` in `progressionInsights.ts`, with tests.
- [x] 4. `LiveRecorder.tsx` full screen; `RunRecorder.tsx` keeps the entry point and recovery on the import page; `ImportRun` reviews the recording. E2E: gated run is recorded, reviewed, saved.
- [x] 5. `RunResult.tsx` and the goal card on the analysis page.
- [x] 6. Phone layout; check at 360, 390, 768, 1440.
- [x] 7. Typecheck, lint, unit, e2e, build; README.
