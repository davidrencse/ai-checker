# Pangram API capability notes

Reviewed against the current [documentation index](https://docs.pangram.com/llms.txt).

| Capability | What the API exposes | Trace integration |
| --- | --- | --- |
| [Models](https://docs.pangram.com/api-reference/models) | Selectors entitled to the key; selectors and minor versions are distinct | Dynamic model menu and recorded result version |
| [Text detection](https://docs.pangram.com/api-reference/ai-detection) | Async task, document fractions, passage labels/confidence and assistance scores | Labeled boxes, reports, saved history, local review filter |
| Extra passage signals | Pangram 4 humanizer flag/score; 4.1 class probabilities ordered Human, AI-Assisted, AI-Generated | Detector details show valid returned probabilities and humanizer flag; raw reports retain all fields |
| [Balance](https://docs.pangram.com/api-reference/balance) | Purchased, subscription-included, and available account balances in USD decimal strings | Live counter and balance details |
| [Monthly usage](https://docs.pangram.com/api-reference/usage) | API-key billable requests and cost per UTC month | Current-month spend and requests; partial failure preserves balance |
| [Plagiarism](https://docs.pangram.com/api-reference/plagiarism-detection) | Online matches, text, source URLs and similarity scores | Separate paid source check with linked matches |
| [File upload](https://docs.pangram.com/api-reference/file-external) | Multipart documents, default model only; current docs emphasize dashboard results | Not integrated; local import handles .txt/.md |
| [Bulk](https://docs.pangram.com/api-reference/bulk-api) | Queued batches, item IDs, one model per job, result paging, 48-hour retention, 1,000 billable units per job | Re-reads passages for the double-check, capped at 900 estimated units |
| [Image](https://docs.pangram.com/api-reference/image-detection), [video](https://docs.pangram.com/api-reference/video-detection) | Separate media endpoints, models and billing | Not integrated in this writing workspace |
| [Limits](https://docs.pangram.com/api-reference/limits) | Account inference QPS limit | Rate-limit errors surfaced to the user |

There is no documented inference sensitivity, temperature, seed, or generative rewriting parameter for the text task endpoint. It accepts text, a model selector, and a public-link option. Trace's review thresholds filter returned scores locally and never alter original classifications.

Balance belongs to the billing account; usage belongs to the API key and month. They are not subtracted to invent a per-document charge. USD amounts are not converted into dashboard scan credits.
