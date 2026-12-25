# Kognis — Deliverables

## Status: verified in a real browser
The app now boots end-to-end in headless Chromium and **every section renders**.
This closes the earlier "nothing renders" question.

### How the boot was verified
The app is gated behind Google sign-in **by design**: `#appShell` starts `hidden`
and only `startApp()` (called from the `initAuth` success callback) reveals it.
With no `clientId`, `initAuth` shows "Sign-in unavailable" and never calls back —
so a blank page is *correct* behavior, not a bug.

To verify the real UI, the test harness:
1. Serves `index.html` over HTTP (ES modules cannot load over `file://`).
2. Intercepts the Google GSI CDN request (`**/gsi/client`) and serves a stub
   `google.accounts.id` that immediately invokes the auth callback with a fake JWT.
3. Overrides the served HTML's inline `clientId:''` with a test value so the gate passes.

**On-disk files were not modified for testing** — the override is applied only to the
served copy.

### Sections confirmed rendering (screenshots taken)
| View | Result |
|------|--------|
| Overview / home | Board readiness dial, subject percentages, summary metrics |
| PYQ | Heading, subject selector, year dropdown, question + 4 numbered options, Prev/Next — visually inspected, coherent |
| Flashcards | Subject chips, chapter list |
| Board Syllabus | Revision stages (Read/Notes 5 XP … PYQ Solved 15 XP), chapter progress |
| JEE Corner | Daily/weekly/monthly strategy cards |
| Focus | Pomodoro/Sprint/Mock timers, start button |
| Leaderboard | Metric + scope selectors, ranked row |

## Fixed defect: level-velocity guard was dead code
`MAX_XP_PER_MIN (120) × LEVEL_WINDOW_MS (5 min) ÷ XP_PER_LEVEL (250) = 2`, exactly
equal to the old `MAX_LEVELS_PER_WINDOW (2)`. Because the test is `> 2`, it could
never fire — the per-minute cap always stopped the user first. There was also an
off-by-one (the level-up under test was counted one event late).

**Fix:** `MAX_LEVELS_PER_WINDOW: 2 → 1`, and the check now counts
`levelsInWindow + newLevels > MAX_LEVELS_PER_WINDOW`.
**Guard test suite: 28/28 passing.**

## Known limitations (honest)
- `questions.json` is demo-sized (22 questions). JEE/NEET entries are authored
  placeholders, not a real previous-year archive.
- The browser verification used a **stubbed** auth + no cloud backend
  (`storeType:'none'`), so cloud sync, real Google sign-in, and Firestore rules
  are **not** exercised by these tests.
- Firestore rules and leaderboard submission are unverified against a live project.

## Files
- `kognis/` — the application (HTML/CSS/JS/JSON)
- `kognis/DELIVERABLES.md` — this file
