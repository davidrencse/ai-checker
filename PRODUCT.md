# Trace

A desktop writing checker powered by Pangram. Users copy, paste or import text, run AI detection, review exact labeled passage boxes, and copy editing feedback. Review options filter returned scores locally; original classifications remain unchanged. Extra detector signals appear when provided. Online source matching is a separate paid action. Real API balances and current-month spend are visible.

The interface is dark with one blue accent, minimal, and direct. No claims of certain authorship or detection evasion. Keys stay on this computer; public report links are disabled. Thorough checks re-read passages separately and report when the readings disagree. Claude edit notes are optional. Text is sent to Pangram only for requested analyses or source checks, and to Anthropic only for requested edit notes. Detection history is stored locally in IndexedDB with no app-imposed cap and can be deleted. Source-check results remain temporary. Stack: React, Vite, Express, Anthropic SDK.

The desktop app (Electron) is the main product; a browser mode exists for development. While it is open it watches the clipboard locally, appears when prose is copied, and checks what the user pastes. Closing the window quits it, and a switch in the popup turns the popups off. Copying alone never sends text or spends credits.
