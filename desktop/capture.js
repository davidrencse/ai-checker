import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';

export const MIN_WORDS = 40;
// Copied text can be very large; this is far more than is needed to recognize it.
const MAX_BYTES = 4_000_000;

// Languages such as Chinese, Japanese and Thai do not put spaces between words, so ask the platform.
const segmenter = new Intl.Segmenter(undefined, { granularity: 'word' });
export function countWords(text) {
  const spaced = text.trim().split(/\s+/u).filter(Boolean).length;
  if (!/[\u0e00-\u0eff\u1000-\u109f\u1780-\u17ff\u3040-\u30ff\u3400-\u9fff]/u.test(text)) return spaced;
  let words = 0;
  for (const part of segmenter.segment(text.slice(0, 20_000))) if (part.isWordLike) words++;
  return Math.max(spaced, words);
}

// Prose is made of words with punctuation around them. Paths, links, email addresses, code and numbers are something else.
const WORD = /^[^\p{L}\p{M}\p{N}{}<>=|\\/]*[\p{L}\p{M}]+(?:['’\u00ad\u200c\u200d\u2011-][\p{L}\p{M}]+)*[^\p{L}\p{M}{}<>=|\\/]*$/u;
// A full stop counts at the end of a word, not inside "main.js". Thai has none and puts a space between sentences.
const SENTENCE_END = /[。！？｡]|\p{STerm}[^\p{L}\s]{0,12}(?:\s|$)|[\u0e00-\u0e7f]\s+[\u0e00-\u0e7f]/u;

// Worth interrupting for: enough words to score, and prose rather than code, logs, tables, names or link lists.
export function looksLikeWriting(text) {
  if (typeof text !== 'string') return false;
  const sample = text.slice(0, 20_000).trim(), words = countWords(sample);
  if (words < MIN_WORDS || !SENTENCE_END.test(sample)) return false;
  const other = sample.split(/\s+/u).filter(part => !WORD.test(part)).length;
  const capitalized = (sample.match(/(?<![\p{L}\p{M}\p{N}])\p{Lu}/gu) || []).length;
  return other / words < .25 && capitalized / words < .5;
}

// Wayland hides the clipboard from background apps, but compositors with the data-control protocol
// (Hyprland, Sway, KDE and others) let wl-paste watch it. Each copy arrives as one base64 line.
function watchWayland({ onText, onEnd }) {
  const script = `[ "$CLIPBOARD_STATE" = sensitive ] && exit 0; { head -c ${MAX_BYTES} | base64 | tr -d '\\n' && echo; } || kill "$PPID"`;
  const child = spawn('wl-paste', ['--type', 'text', '--watch', 'sh', '-c', script], { stdio: ['ignore', 'pipe', 'ignore'] });
  let buffer = '', stopped = false;
  const startedAt = Date.now();
  const end = error => { if (!stopped) { stopped = true; onEnd(error); } };
  child.stdout.setEncoding('latin1');
  child.stdout.on('data', chunk => {
    buffer += chunk;
    for (let end; (end = buffer.indexOf('\n')) >= 0;) {
      const line = buffer.slice(0, end); buffer = buffer.slice(end + 1);
      // wl-paste reports what was already on the clipboard when it starts; that is not a new copy.
      if (!stopped && line && Date.now() - startedAt > 400) onText(Buffer.from(line, 'base64').toString('utf8'));
    }
  });
  child.on('error', end);
  child.on('exit', () => end(null));
  return () => { stopped = true; child.kill(); };
}

// Password managers mark what they copy so that clipboard tools leave it alone.
const PRIVATE_FORMATS = ['org.nspasteboard.ConcealedType', 'ExcludeClipboardContentFromMonitorProcessing', 'x-kde-passwordManagerHint'].map(format => `electron application/osclipboard;format="${format}"`);

// Everywhere else the system clipboard can be read directly.
function watchByPolling({ clipboard, onText, every = 500 }) {
  // Remember a fingerprint, not the text: whatever was copied, passwords included, should not stay in memory here.
  const fingerprint = text => createHash('sha256').update(text).digest('base64');
  let last = null, timer, stopped = false;
  async function look() {
    try {
      const text = (await clipboard.readText()).slice(0, MAX_BYTES), mark = fingerprint(text), first = last === null, changed = mark !== last;
      last = mark;
      if (changed && !first && text && !(await Promise.all(PRIVATE_FORMATS.map(format => clipboard.has(format).catch(() => false)))).some(Boolean) && !stopped) onText(text);
    } catch { /* Another program can hold the clipboard for a moment; the next look will see it. */ }
    if (!stopped) timer = setTimeout(look, every);
  }
  look();
  return () => { stopped = true; clearTimeout(timer); };
}

// On Wayland, Chromium can go on believing it owns the clipboard after another app has copied, and then
// pastes its own old text. Copying through wl-copy keeps it from ever claiming ownership.
export function copyText(text, { clipboard, wayland = onWayland() }) {
  if (!wayland) return clipboard.writeText(text);
  return new Promise((done, fail) => {
    const child = spawn('wl-copy', ['--type', 'text/plain;charset=utf-8'], { stdio: ['pipe', 'ignore', 'ignore'] });
    child.on('error', () => clipboard.writeText(text).then(done, fail));
    child.on('exit', code => code ? clipboard.writeText(text).then(done, fail) : done());
    child.stdin.on('error', () => {}); child.stdin.end(text);
  });
}
const onWayland = () => process.platform === 'linux' && !!process.env.WAYLAND_DISPLAY;

// onProblem hears why copies cannot be noticed: 'missing' (wl-clipboard is not installed) or 'unsupported' (the desktop does not allow it). null means all is well.
export function watchClipboard({ clipboard, onText, onProblem = () => {}, wayland = onWayland() }) {
  if (!wayland) return watchByPolling({ clipboard, onText });
  let stop, timer;
  const start = () => {
    const startedAt = Date.now(); timer = setTimeout(() => onProblem(null), 1500);
    stop = watchWayland({ onText, onEnd: error => {
      clearTimeout(timer);
      // Interrupted after working for a while: start another. Not installed: look again now and then, so installing it is enough.
      if (error?.code === 'ENOENT') { onProblem('missing'); timer = setTimeout(start, 10_000); }
      else if (!error && Date.now() - startedAt > 3000) timer = setTimeout(start, 1000);
      else { onProblem('unsupported'); stop = watchByPolling({ clipboard, onText }); }
    } });
  };
  start();
  return () => { clearTimeout(timer); stop(); };
}
