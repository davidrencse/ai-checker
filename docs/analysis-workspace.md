# Analysis workspace

After a successful analysis, Trace opens an overview with document composition, mapping coverage, interactive passage maps, an organizer, and a selected-passage inspector. The original document and feedback remain available through the result-view buttons. This is an extension of the dark workspace with one blue accent described in DESIGN.md.

## Reading the charts

- **2D:** horizontal position is the start of a mapped passage within the returned document. Vertical position is the returned AI-assistance score, on a fixed 0–1 scale. The dashed line is the local review threshold.
- **3D:** the same document position and score are joined by passage word count on the floor's second axis. Word count is scaled to the longest currently visible scored passage; its maximum is labeled. Dragging rotates the orthographic projection. Rotation/tilt sliders and reset support keyboard use. The dashed plane is the review threshold.
- Squares represent AI-generated, diamonds AI-assisted, and outlined circles human-written passages. Unclassified points have dashed outlines. Labels, shapes, and the table carry the information without relying on color.
- Search and filters update the plotted subset. Sorting changes table order without changing the original passage IDs or chart positions. Missing scores are omitted from charts, kept in the table, and sorted last in either direction.
- Charts are SVG projections of the actual returned data, without an added WebGL dependency or simulated scores. Dense or overlapping points can always be selected precisely from the table.

## Precision and interpretation

The data contract follows [Pangram's AI detection documentation](https://docs.pangram.com/api-reference/ai-detection): fractions describe classified text, assistance scores are 0–1, and passage offsets reference returned text. Trace preserves raw results in JSON reports.

Verified code-point offsets are preferred, with exact UTF-16 matching as a compatibility fallback. Offset-free passages use exact text matches. Ambiguous repeated text with contradictory offsets is not labeled. Mapped ranges are sorted by document position and overlaps are excluded. Coverage reports the share of non-whitespace Unicode characters covered by verified ranges; it is not a quality or accuracy score.

Fractions are validated before display and presented with up to one decimal percentage point. Missing values are never coerced to zero. Composition bars require all three valid fractions and a sum within 0.015 of one. No renormalization changes the returned values.

Suggestions are deterministic English editorial checks for vague source attribution, abstract phrasing, unspecified quantities, long sentences, and redundant conclusion transitions. Each triggered check includes its exact evidence and an editorial priority. The fallback explicitly says no specific edit was flagged. These are suggestions to review in context, not proof of a writing defect or an explanation of the detector. Copied feedback includes the evidence excerpts.

## Double-check and edit notes

`crossCheckPlan` picks passages and builds the separate readings; `/api/crosscheck` runs them as one Pangram bulk job; `compareReadings` combines them. The most ambiguous scores go first when a draft exceeds the job limit. Re-read windows are averaged by length. A missing half discards the halves reading, and missing scores are never treated as zero. Halves are never mixed with neighboring text, so one passage cannot affect another's result.

Results are stored as `traceCrossCheck` and `traceNotes` beside the untouched Pangram response, and are saved by analysis ID even if another document has been opened. A failed double-check leaves the first reading in place and can be retried without a new full scan. In the 2D map, a vertical line shows the range across readings.

## Organization and persistence

The table sorts by document position, classification, numeric score, word count, or review status. Search includes passage text, labels, and personal notes. Twenty rows are shown per page; CSV includes all matching rows in the selected sort order. CSV cells are quoted and formula-leading values are escaped.

Review status and notes are stored as `traceReview`, keyed by original passage index, alongside the saved result in IndexedDB. Writes are serialized. JSON reports include these annotations. New scans create separate history entries, preventing old notes from being silently attached to changed text. Source-check results remain temporary.

History can be searched by title and sorted by date, title, or word count. Review controls are local and do not submit inference requests. If browser storage fails, the screen reports the failure and the JSON report can preserve the current notes.

## Surface design and validation

Operate mode. DM Sans, canvas #101010, paper #171717, text #e8e8e8, secondary #a3a3a3, lines #343434, and the blue accent #86a4ff come from the rest of the app. The result overview leads into a large map and a narrower passage inspector, followed by a sortable table. On phones the inspector follows the explorer and selecting a passage scrolls it into view. The table scrolls within its own region. Chart labels increase proportionally on narrow viewports.

`npm test` covers the logic. Fixture-driven Chrome checks (`npm run test:browser`) cover 2D/3D controls, keyboard selection, exports, persisted annotations, missing data, mapping failures, pagination, and 375px/844px layouts. Desktop and mobile captures are in `artifacts/analysis-2d.png`, `artifacts/analysis-3d.png`, and `artifacts/analysis-mobile.png`. No paid inference request was used for this verification.
