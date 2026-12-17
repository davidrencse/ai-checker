# Trace

A local AI writing checker with a dark monochrome workspace. Check a draft with Pangram, inspect labeled passage boxes, and copy a single block of editing feedback into your writing assistant.

![Trace workspace](artifacts/desktop.png)

## Features

- AI-generated, AI-assisted, and human-written document breakdowns.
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

1. Paste a draft or import `.txt` / `.md`. Trace accepts at least 50 words and up to 100,000 characters.
2. Click **Analyze text**. This submits text to Pangram and uses credits.
3. Select a labeled passage box to see editing notes and detector details.
4. Under **Which passages need feedback?**, choose weaker, moderate, or strong signals. This changes Review badges and copied feedback without another API call.
5. Click **Copy feedback**, or download the JSON report.
6. Optionally choose **Check sources (uses credits)** for a separate online plagiarism check.

Review options use assistance-score thresholds of 0.2, 0.5, and 0.8. They are local filters, **not controls over Pangram's detector sensitivity**. Original labels and document percentages remain unchanged. Missing scores are not invented or thresholded.

Automatic selection prefers the Pangram 4 selector when available, otherwise Pangram's default. Advanced options show the model catalog returned for your key. Results record both the selector and actual model version.

## Credits

The header shows the account's available USD API balance and current-month API-key spend. Click it for purchased/subscription balances, billable requests, and manual refresh. Reads do not run inference. Values refresh after analyses and source checks; upstream accounting may take time to reflect a recent task. Dashboard scan credits are separate. Unknown balances display as unavailable rather than zero.

## Privacy and limits

The API key stays on the server; `.env` is ignored by Git. Text is sent to Pangram only for requested actions. Public analysis links are disabled. Pangram's data policies apply.

Completed detection results, including draft text, are stored in **IndexedDB in this browser**, without an artificial 20-entry cap. Delete entries or all history in the app. Clearing site data also deletes history. Browser quotas and eviction policies apply. Storage failures are reported; results remain in memory for the current page. Source-check results are temporary and included in reports downloaded while they are open.

Percentages represent shares of classified text, not proof or probability of authorship. Editing notes use writing rules and do not explain Pangram's reasoning. Exact passage matching prevents unrelated text from receiving labels. Stopping the wait cannot cancel a task already submitted to Pangram or reverse its charge.

The server binds to `127.0.0.1`. It has no user authentication and is intended for local use. Native PDF/DOCX upload, bulk jobs, image detection, and video detection are not wired into this UI. See the [API capability notes](docs/api-capabilities.md) for upstream options.

## Build and verify

```sh
npm test
npm run build
npm start
```

The production server serves `dist/`. Unit tests cover passage mapping, Unicode, classification, review filtering, and feedback selection.

```sh
# Deterministic browser checks; no paid scans
npm run test:browser

# Optional real integration check; submits the example and uses credits
node tests/browser-check.mjs --live
```

Browser checks require Google Chrome and a running server on port 3000. Fixtures verify settings, passage details, copy/download, source-check UI, local history persistence, credit errors, and mobile overflow. Screenshots in `artifacts/` use example text and fixture balances, never private drafts or account balances.

## Structure

| Path | Purpose |
| --- | --- |
| `src/main.jsx` | React workspace and analysis flow |
| `src/style.css` | Dark monochrome visual system |
| `src/analysis.js` | Passage mapping, review filters, feedback |
| `src/history.js` | IndexedDB history |
| `server.js` | Express and server-side Pangram proxy |
| `tests/` | Unit and browser checks |
| `run.bat` | Windows launcher |

Built with React 19, Vite 6, Express 5, Lucide, and locally bundled DM Sans.
