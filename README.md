# Trace

A local AI writing checker with a dark monochrome workspace. Check a draft with Pangram, inspect labeled passage boxes, and copy a single block of editing feedback into your writing assistant.

![Trace workspace](artifacts/desktop.png)

## Features

- AI-generated, AI-assisted, and human-written document breakdowns.
- A completed-analysis workspace with interactive 2D and rotatable 3D passage maps.
- Search, classification/review filters, sortable columns, pagination, and CSV export.
- Per-passage review status and notes, saved with each analysis in this browser.
- Exact evidence excerpts and prioritized editing suggestions, separate from detection scores.
- Labeled passage boxes with confidence, assistance scores, and editing notes.
- Plain-language options to include weaker signals or focus on stronger ones.
- One copyable feedback block with marked passages and revision guidance.
- Available model selection, humanizer flags, and class probabilities when returned.
- Optional online source matching using Pangram's plagiarism endpoint.
- Real USD API balance, current-month spend, and billable request count.
- Saved browser history with no app-imposed entry limit and deletion controls.
- Text/Markdown import, JSON reports, keyboard focus, and mobile layouts.

## Setup

Requires **Node.js 20.19+** and a Pangram API key with account credits.

```sh
git clone https://github.com/davidrencse/ai-checker.git
cd ai-checker
npm ci
```

Copy `.env.example` to `.env`:

```powershell
# Windows PowerShell
Copy-Item .env.example .env
```

```sh
# macOS / Linux
cp .env.example .env
```

Set your values without quotes:

```dotenv
PANGRAM_API_KEY=your_pangram_api_key
PORT=3000
```

```sh
npm run dev
```

Open **http://localhost:3000**. On Windows, double-click `run.bat` to set up a missing environment file, install missing dependencies, start port 3000, and open the browser. Keep its terminal open while using Trace.

## Use

1. Paste a draft or import `.txt` / `.md`. Trace accepts text of any length; Pangram itself may reject text it cannot score.
2. Click **Analyze text**. This submits text to Pangram and uses credits.
3. The completed analysis opens in **Analysis overview**. Switch between **2D** and **3D**, select a point or table row, and inspect its text and suggestions. Drag the 3D plot or use its rotation/tilt controls.
4. Search passages and notes, filter classifications or review status, and click column headings to sort. The map follows these filters. Set the review threshold to choose which scored passages enter copied feedback; this never makes another API call.
5. Add notes and mark passages **To review**, **Revising**, or **Reviewed**. Export filtered rows as CSV, copy feedback, or download a JSON report including all your notes. **Document & feedback** retains the full document, original passage boxes, detector details, and copyable feedback block.
6. Optionally choose **Check sources (uses credits)** for a separate online plagiarism check.

Review options use assistance-score thresholds of 0.2, 0.5, and 0.8. They are local filters, **not controls over Pangram's detector sensitivity**. Original labels and document percentages remain unchanged. Missing scores are not invented or thresholded.

Automatic selection prefers the Pangram 4 selector when available, otherwise Pangram's default. Advanced options show the model catalog returned for your key. Results record both the selector and actual model version.

## Credits

The header shows the account's available USD API balance and current-month API-key spend. Click it for purchased/subscription balances, billable requests, and manual refresh. Reads do not run inference. Values refresh after analyses and source checks; upstream accounting may take time to reflect a recent task. Dashboard scan credits are separate. Unknown balances display as unavailable rather than zero.

## Privacy and limits

The API key stays on the server; `.env` is ignored by Git. Text is sent to Pangram only for requested actions. Public analysis links are disabled. Pangram's data policies apply.

Completed detection results, including draft text, are stored in **IndexedDB in this browser**, without an artificial 20-entry cap. Delete entries or all history in the app. Clearing site data also deletes history. Browser quotas and eviction policies apply. Storage failures are reported; results remain in memory for the current page. Source-check results are temporary and included in reports downloaded while they are open.

Percentages represent shares of classified text, not proof or probability of authorship. Missing/invalid fractions display as “Not returned”; incomplete composition bars are omitted. Exact verified offsets take precedence when matching repeated text, including Unicode. Ambiguous and overlapping ranges are omitted and mapping coverage is shown. Coverage measures non-whitespace characters, not detector accuracy.

Editing suggestions use English writing rules and quote the wording that triggered each check. They do not explain Pangram's reasoning or improve its underlying detection accuracy. A high score alone does not trigger an invented writing issue. Stopping the wait cannot cancel a task already submitted to Pangram or reverse its charge.

The server binds to `127.0.0.1`. It has no user authentication and is intended for local use. Native PDF/DOCX upload, bulk jobs, image detection, and video detection are not wired into this UI. See the [API capability notes](docs/api-capabilities.md) for upstream options.

## Build and verify

```sh
npm test
npm run build
npm start
```

The production server serves `dist/`. Unit tests cover repeated/Unicode passage mapping, missing scores and percentages, numeric sorting, review filtering, evidence excerpts, and feedback selection.

```sh
# Deterministic browser checks; no paid scans
npm run test:browser

# Optional real integration check; submits the example and uses credits
node tests/browser-check.mjs --live
```

Browser checks require Google Chrome and a running server on port 3000. Fixtures verify both charts, keyboard selection, sorting/filtering, CSV/JSON exports, notes after reload, pagination, incomplete/unmatched results, existing document/source workflows, credit errors, and mobile overflow. Screenshots in `artifacts/` use example text and fixture balances, never private drafts or account balances. See [the analysis workspace notes](docs/analysis-workspace.md) for chart definitions and review behavior.

## Structure

| Path | Purpose |
| --- | --- |
| `src/main.jsx` | React workspace and analysis flow |
| `src/AnalysisWorkspace.jsx` | Analysis maps, passage explorer, notes and suggestions |
| `src/analysis-workspace.css` | Responsive analysis surface using the existing visual system |
| `src/style.css` | Dark monochrome visual system |
| `src/analysis.js` | Passage mapping, review filters, feedback |
| `src/history.js` | IndexedDB history |
| `server.js` | Express and server-side Pangram proxy |
| `tests/` | Unit and browser checks |
| `run.bat` | Windows launcher |

Built with React 19, Vite 6, Express 5, Lucide, and locally bundled DM Sans.
