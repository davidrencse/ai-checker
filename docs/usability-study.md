# Trace simulated novice usability study

Date: 18 December 2026. Method: independent agent walkthrough of the running local application, using Playwright interactions and existing baseline screenshots. This is an expert simulation through a first-time, nontechnical user's lens, not human participant research. No participant times, satisfaction ratings, SUS/SEQ scores, or population success rates were collected or inferred.

## Questions and method

Can a new user distinguish classification shares, assistance scores, and confidence? Can they find an actionable passage and read it in full? Can they filter and sort without losing context? Can they save a review, move onward, and recover the saved document?

Six task scenarios were exercised at 1440 × 1050 and 375 × 844 with the app on localhost:3000. All `/api/` calls were intercepted; the example bakery draft produced three fixed passages (scores 0.02, 0.96, 0.55). No paid scans or source checks occurred. Assertions and DOM observations came from `.tmp-usability.mjs`. Existing `artifacts/analysis-2d.png` and `artifacts/analysis-mobile.png` supplied baseline visual evidence. The mobile screenshot uses the optional 3D view; the interaction walkthrough began in 2D. No conclusions about detector accuracy are made.

Severity: high means a central task is obstructed or there is meaningful risk of reviewing the wrong content; medium means recoverable confusion or extra navigation; low means minor friction. These are evaluator judgments, not participant ratings.

## Baseline task observations

| Task and success criterion | Observed behavior | Assessment |
| --- | --- | --- |
| Understand what the results mean without treating a score as probability | Composition explicitly says “Shares of classified text, not probability of authorship.” Inspector says “High confidence · score 0.96” without nearby definition of the score. | Composition explanation succeeds; score/confidence distinction needs clarification. Actual human comprehension is unmeasured. |
| Find what to revise | Passage 2 is initially selected with a concrete wording suggestion and evidence quote. The chart occupies the principal desktop space and precedes the explorer on mobile. | Recommendation discoverable; actionable navigation competes with chart. |
| Inspect the complete passage and suggestions | Clicking Inspect passage 2 works and exposes “Trade abstractions for specifics” with “rapidly evolving landscape.” Its desktop blockquote has scrollHeight 277px and clientHeight 210px; baseline screenshot visibly cuts off the ending. | High: text is clipped in the reading panel. Full document is a possible recovery. |
| Filter and sort | Searching the saved note returns one row. Human classification filter returns P1 only. Score sorting puts P2 first. However, inspector still displays P2 when only P1 matches and chart asks for a selection. Mobile screenshot exposes only first two table columns without horizontal scrolling. | Functional controls succeed. High: selected passage/filter context mismatch. Medium: mobile score/status discoverability. |
| Add note, mark reviewed, find next | Entered a note and selected Reviewed. Save acknowledgement appeared, and count became 1/3. No dedicated next review or return-to-list action existed. | Save succeeds; continuation requires manual list navigation. |
| Recover to list/full document and saved history | Mobile Inspect passage 3 scrolls its inspector to y≈24px, with no page horizontal overflow. Read in document changes views but immediate recorded scroll position remains 1921px. Reload → Saved history → saved draft → P2 restores note and Reviewed status. | Persistence succeeds. Document scroll target requires explicit retest; immediate scroll observation alone does not establish final viewport after rendering. |

The entire walkthrough submitted exactly one intercepted analysis request. Review interactions and reopening history did not initiate additional scans.

## Prioritized baseline findings

1. **High — incomplete reading surface:** the full text exists in the DOM but the desktop selected-passage block is shorter than its contents. Show the entire passage or provide an explicit, accessible expansion control.
2. **High — stale inspector context after filtering:** selecting the human-only filter leaves the AI-generated passage editable without warning. Synchronize selection, clear it, or explicitly explain that it lies outside the current filters.
3. **Medium — score meaning is too remote:** confidence and decimal assistance score appear together without explaining their relationship. Put plain-language 0–1 score guidance next to the working review area and make clear it is not an authorship probability.
4. **Medium — navigation burden:** charts precede actionable passages; mobile selection jumps down successfully but there is no equally clear way back or to the next review. Provide start, next, and return controls; make charts optional.
5. **Medium — mobile comparison is hidden:** status and score are outside the initial table viewport. Expose both in each mobile row and offer a visible sorting control.
6. **Pending verification — Read in document destination:** verify the chosen passage is in view and focus follows the change, rather than preserving an unrelated vertical position.

## Retest results

Ran `node .tmp-usability.mjs --retest` after implementation and again after adding keyboard and larger-text checks. Both runs completed successfully, each with exactly one intercepted analysis request and no live scan. The baseline high-severity findings are resolved in the tested fixture; medium findings are materially improved as follows.

| Finding | Retest evidence | Status |
| --- | --- | --- |
| Clipped passage | P2 desktop blockquote now has scrollHeight = clientHeight = 207px, with its complete text retained. | Resolved for fixture |
| Filter/inspector mismatch | Human-only filter still preserves P2, but now visibly says “This passage is outside your current filters” and provides Show all passages. | Resolved through explicit context |
| Score explanation | Working review area now defines the 0–1 scale and says it is not an authorship probability; inspector separates assistance score from classification confidence. | Improved; human comprehension remains unmeasured |
| Finding and continuing reviews | Map starts collapsed. Review flagged passages selects P2. Mark reviewed & continue advances to P3. Back to passages scrolls the list to y≈20px on desktop and focuses it. | Resolved for tested route |
| Mobile hidden metadata | All five row cells display within x=33–342px of the 375px viewport, including score 0.96 and Reviewed status. Sort passages dropdown sorts by assistance score. No horizontal page overflow. | Resolved |
| Full-document destination | Read in document focuses selected P3, visible at y≈314px with height≈217px in the 844px-high mobile viewport after rendering. | Verified |
| Persistence and filtering | Note search still returns one row; reopening Saved history restores the exact note and Reviewed status. | No regression observed |

Additional accessibility checks: Enter activates Larger text, Next passage, and Back to passages. The latter moves focus to the list. Larger text computes to 19px; the selected P2 paragraph remains fully visible without internal clipping at 375 × 844 (422px content height) and 720 × 525 (211px content height), with no horizontal page overflow. The 720 × 525 viewport is a layout-width proxy for a 1440 × 1050 window at 200% zoom, **not a test of browser-native 200% zoom**. Screen-reader behavior, complete tab order, contrast ratios, and actual browser zoom were not validated by this study.

Residual minor consistency concern: the full-document view retains the older compact “High confidence / Score 0.96” wording, while the overview now names the score and confidence distinctly. The explicit explanation in the overview helps, but matching terminology across views would reduce interpretation effort. No remaining task-blocking failure was observed in the six tested fixture workflows.

## Limits and recommended human follow-up

This small fixture has three short passages and a predictable high-score passage. It does not represent long documents, users with assistive technology, low vision, low literacy, unfamiliarity with AI terminology, network failures, or detector reliability. Automated controls establish functional behavior, not ease, confidence, or comprehension. Source code was consulted only to locate controls; workflow success above is based on actual browser interaction.

For a real formative study, recruit 5–8 first-time users of the intended audience, including mobile users and users with varied technical experience. Use moderated think-aloud sessions, allow participants to interpret results in their own words, and avoid coaching them toward score-based accusations or unnecessary rewriting. Deliver the six scenarios above without naming controls. Record completion, wrong turns, requests for help, interpretations, and optional task ease ratings with consent. Ask “What would you do next?” and “What does this number tell you?” before debriefing. Report observed counts separately from evaluator interpretation. Do not use this simulated study as a usability benchmark.

Pilot checklist: verify fixture isolation; reset browser storage; confirm desktop/mobile dimensions; check readable screenshot capture and keyboard access; confirm no charge-triggering calls; rehearse neutral prompts; check recording consent and data handling; verify participants can stop at any time.
