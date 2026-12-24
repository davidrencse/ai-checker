# Trace

A desktop app that checks writing with Pangram. Copy a body of text in any app and Trace pops up. Press Ctrl+V and the check starts by itself. Open the full window to inspect each passage and copy editing feedback.

![Trace popup](artifacts/app-popup.png)
![Trace result](artifacts/app-result.png)

## Features

- AI-generated, AI-assisted, and human-written document breakdowns.
- Interactive 2D and 3D passage maps.
- Search, classification/review filters, sortable columns, pagination, and CSV export.
- Per-passage review status and notes, saved with each analysis.
- Thorough checks that re-read passages on their own and in halves, then report whether the result held.
- Optional edit notes from Claude.
- Labeled passage boxes with confidence, assistance scores, and editing notes.
- One copyable feedback block with marked passages and revision guidance.
- Available model selection, humanizer flags, and class probabilities when returned.
- Optional online source matching using Pangram's plagiarism endpoint.
- Real USD API balance, current-month spend, and billable request count.
- Saved history on this computer, with no app-imposed entry limit and deletion controls.
- Text/Markdown import, JSON reports, keyboard focus, and layouts for narrow windows.

## Setup

Requires **Node.js 22.12+** and a Pangram API key with account credits.

```sh
git clone https://github.com/davidrencse/ai-checker.git
cd ai-checker
npm ci
```

Then start the app. It asks for your Pangram key the first time:

```sh
npm run app
```

On Windows you can double-click `run.bat` instead. An Anthropic key is optional and only used for edit notes.

### Install it

| System | Command | Result |
| --- | --- | --- |
| Linux | `npm run app:install` | Builds Trace and adds it to your app launcher |
| Windows | `npm run app:build` | Installer in `release/` |
| macOS | `npm run app:build` | Disk image in `release/` (unsigned) |

Build on the system you are building for. After an update on Linux, just open it again: the new version takes over from the old one. With systemd, the launcher entry also keeps Trace under 1.5 GB of memory (it normally uses 200 to 350 MB), so a fault in it cannot slow down or take down the desktop. Start it with `--background` to begin hidden, for example from your login items. It serves its own page on `127.0.0.1:47831`, so that port must be free.

On Wayland, watching the clipboard needs `wl-clipboard` and a compositor that supports the data-control protocol, such as Hyprland, Sway or KDE.

## Copy and paste to check

- Trace appears when you copy at least 40 words of prose. It ignores short text, code, links, logs, and items a password manager marks as private.
- Copied text is only looked at on your computer to decide whether to appear. Nothing is saved or sent until you paste.
- Pasting starts a paid check with your last **Thorough** or **Quick** choice. Pasting fewer than 40 words only fills the box, so you choose whether to check it. Pasting over a result starts a new check, unless it is the text you just checked.
- Trace is see-through and floats over your other windows, so it never takes a share of the screen, even in a tiling window manager. It opens small; **Full window** has everything else. Set how see-through it is in **Settings**. Blur behind the window comes from your desktop on Linux.
- Trace only watches for copies while it is open. Press Esc to hide the popup until your next copy. Close the window to turn Trace off; nothing pops up until you open it again. If a check is still running, Trace finishes and saves it first.
- To keep Trace open without popups, use the **Popups** switch at the top of the small window, **Settings**, or the tray menu. It remembers your choice.
- An unfinished draft in Trace is never replaced without asking.

## Use

1. Paste a draft or import `.txt` / `.md` (files up to 400 KB). Pasting 40 or more words into an empty box starts the check. Pangram may reject text it cannot score.
2. Choose **Thorough** (the default) or **Quick**, then click **Analyze text**. This submits text to Pangram and uses credits. Thorough usually costs 2–4 times a quick check, and more when a draft has many short passages.
3. The completed analysis opens in **Analysis overview**. Switch between **2D** and **3D**, select a point or table row, and inspect its text and suggestions. Drag the 3D plot or use its rotation/tilt controls.
4. Search passages and notes, filter classifications or review status, and click column headings to sort. The map follows these filters. Set the review threshold to choose which scored passages enter copied feedback; this never makes another API call.
5. Add notes and mark passages **To review**, **Revising**, or **Reviewed**. Export filtered rows as CSV, copy feedback, or download a JSON report including all your notes. **Document & feedback** retains the full document, original passage boxes, detector details, and copyable feedback block.
6. Optionally choose **Check sources (uses credits)** for a separate online plagiarism check.

Review options use assistance-score thresholds of 0.2, 0.5, and 0.8. They are local filters, **not controls over Pangram's detector sensitivity**. Original labels and document percentages remain unchanged. Missing scores are not invented or thresholded.

Automatic selection prefers Pangram 4.1, then 4, otherwise Pangram's default. Advanced options show the model catalog returned for your key. Results record both the selector and actual model version.

## Thorough checks

Pangram has no sensitivity or effort setting, so Trace gets a more careful answer by asking more than once:

1. Pangram reads the full draft. You can start reviewing this result right away.
2. Trace sends back each passage that is not confidently human (label human, high confidence, score 0.20 or lower). It is read alone, and in two halves if it has at least 100 words. Passages under 40 words are not re-read.
3. The median score is used for sorting, review flags, and copied feedback. If any reading changes the label, or scores differ by more than 0.30, the passage is marked **Mixed readings** and should be treated as inconclusive. When one half scores much higher, Trace says which.

Pangram's original labels, scores, and percentages stay in the report unchanged. The word limits and the 0.30 cutoff are Trace's choices, not Pangram's, and have not been measured against a set of texts with known authorship. Agreement shows that a result is repeatable, not that it is correct. You can also run **Double-check** later on a quick or saved analysis.

## Edit notes from Claude

**Get edit notes** sends the draft to Anthropic's Claude Opus 5.6, using high-effort thinking. It replaces the basic wording checks for that analysis. Detector labels and scores are not sent, and Claude is told not to guess at authorship or suggest ways around detectors. Any note that does not quote its passage exactly is removed. If a safety filter declines the request, Anthropic retries it on a fallback model. Claude Opus 5.6 requires 30-day data retention.

## Credits

The header shows the account's available USD API balance and current-month API-key spend. Click it for purchased/subscription balances, billable requests, and manual refresh. Reads do not run inference. Values refresh after analyses and source checks; upstream accounting may take time to reflect a recent task. Dashboard scan credits differ. Unknown balances display as unavailable rather than zero.

## Privacy and limits

Keys are saved in `settings.json` in the app's data folder, readable only by your user account but not encrypted, and are never shown again in the window. Run from source, the app also reads `.env`; a key saved in Settings wins. The app's server listens only on `127.0.0.1` and only answers Trace's own window. Text is sent to Pangram only for requested actions, and to Anthropic only when you choose **Get edit notes**. Public analysis links are disabled. Pangram's data policies apply.

Completed detection results, including draft text, are stored unencrypted in **IndexedDB** in the app's data folder, with no entry cap. Delete entries, or all history (it asks first), in the app. Storage quotas apply. Storage failures are reported; results remain in memory for the current page. Source-check results are temporary and included in reports downloaded while they are open.

Percentages represent shares of classified text, not proof or probability of authorship. Missing/invalid fractions display as “Not returned”; incomplete composition bars are omitted. Exact verified offsets take precedence when matching repeated text, including Unicode. Ambiguous and overlapping ranges are omitted and mapping coverage is shown. Coverage measures non-whitespace characters, not detector accuracy.

Unless you request edit notes from Claude, editing suggestions use English writing rules and quote the wording that triggered each check. They do not explain Pangram's reasoning or improve its underlying detection accuracy. A high score alone does not trigger an invented writing issue. Stopping the wait cannot cancel a task already submitted to Pangram or reverse its charge.

The browser development server (`npm run dev`) has no authentication and is for local use only. PDF/DOCX upload, general bulk jobs, image and video detection are not included. See the [API capability notes](docs/api-capabilities.md) for upstream options.

## Build and verify

```sh
npm test           # unit, server and fuzz tests
npm run test:fuzz  # fuzz tests only; FUZZ_SEED=<seed> repeats a failure
npm run test:app   # the real app in a private headless desktop (Linux; needs sway, wl-clipboard, wtype)

# The page in a normal browser, for development. Reads keys from .env.
npm run dev
npm run test:browser          # no paid scans
node tests/browser-check.mjs --live  # submits the example and uses credits
```

`test:app` needs `npm run build` first. It uses real clipboard events and key presses, then random copies, pastes and clicks. Add `-- --x11` to test the clipboard polling used on Windows, macOS and X11 (also needs Xwayland and xclip). It does not touch your own screen or clipboard, and stands in for Pangram inside the app. It rewrites the two screenshots above. Browser checks require Google Chrome and `npm run dev` on port 3000. Screenshots in `artifacts/` use example text and fixture balances, never private drafts or account balances. See [the analysis workspace notes](docs/analysis-workspace.md) for chart definitions and review behavior.

## Structure

| Path | Purpose |
| --- | --- |
| `src/main.jsx` | React workspace and analysis flow |
| `src/AnalysisWorkspace.jsx` | Analysis maps, passage explorer, notes and suggestions |
| `src/analysis-workspace.css` | Responsive analysis surface using the existing visual system |
| `src/style.css`, `src/readability.css` | Dark visual system with one blue accent |
| `src/analysis.js` | Passage mapping, review filters, feedback |
| `src/history.js` | IndexedDB history |
| `server.js` | Express and server-side Pangram proxy |
| `reviewer.js` | Claude edit notes and quote verification |
| `tests/` | Unit, server, fuzz, app and browser checks |
| `desktop/` | Electron app: window, tray, clipboard watching, settings |
| `src/Popup.jsx`, `src/popup.css` | Copy-and-paste popup |
| `src/Settings.jsx`, `src/glass.css` | Settings; the see-through look of the desktop app |
| `run.bat` | Windows launcher |

Built with Electron, React 19, Vite 6, Express 5, Lucide, and locally bundled DM Sans.
