# Trace design

Operate mode: a dark document-review workspace with one accent color. A compact top navigation replaces the sidebar. The draft leads; analysis and review options sit alongside it on desktop and below it on mobile. No slogans, decorative illustrations, gradients, or feature grid.

Palette: canvas #101010, header #131313, paper #171717, primary text #e8e8e8, supporting text #a3a3a3, dividers #343434. The single accent is an editor's blue pencil, #86a4ff, with #5b72c4 for partial strength and #0c1330 for text on it. It marks AI-written text (deeper for AI-assisted), the main action, selection, and keyboard focus; human-written text stays gray. DM Sans carries all text; headings use medium weight and restrained tracking. Controls have 5px radii; document panels 10px. No panel shadows.

Passage boxes preserve exact returned text, show original labels and confidence, and distinguish categories using blue-tinted or plain fills and border styles. The Review badge reflects a local score filter. Selected passages have a visible neutral outline. Copyable feedback is one plain-text block. Extra model signals live in disclosure controls. Credits show actual USD balances and monthly usage.

Keyboard focus is visible, numeric values are tabular, reduced motion is respected, and text and controls remain readable at 375px. Errors explain recovery. Completed analyses persist in IndexedDB with deletion controls and no artificial entry cap.

Dashed borders and stripes mean inconclusive, and nothing else. Reading comparisons use a neutral 0–1 track with every value also listed as text. Deeper steps run beside the first result with elapsed time and a way to stop waiting.

The popup is its own layout, 460 by 620, with one job per state: paste, reading, result. The header and buttons stay put and only the middle gives way. Its signature is the draft trace: one sheet that holds an outline of what was copied, then the user's own text drawn line by line, then the same lines marked with the result. AI-generated text is a thick stroke, AI-assisted a medium one, human-written a thin gray one, and inconclusive passages are striped, with the same stripe beside the sentence that explains them. Pointing at a line quotes it, and clicking opens that passage in the full window. Three such lines form the app icon. The only ambient motion is light moving through the lines in reading order while a check runs.

The desktop app is one pane of dark glass, 75 percent solid by default and adjustable from 50 to 100. It always floats, small first, and leaves desktop visible around it. Surfaces inside it are thin tints rather than solid panels, and blue tints are deep rather than light, so every text stays at 4.5:1 or better at the default setting even over a white page. The page in a browser stays solid.
