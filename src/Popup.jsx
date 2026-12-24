import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Check, CircleAlert, Copy, Info, LoaderCircle } from 'lucide-react';
import { Elapsed } from './AnalysisWorkspace';
import { plainError } from './Settings';
import './popup.css';
import { analysisCoverage, crossCheckPlan, formatPercent, sentencesOf, validFraction } from './analysis';

const KINDS = [['ai', 'fraction_ai', 'AI-generated'], ['assisted', 'fraction_ai_assisted', 'AI-assisted'], ['human', 'fraction_human', 'Human-written']];
const NONE = [], MAX_BARS = 320, VERY_LONG = 120_000;
const isMixed = w => w.crossCheck?.stable === false;
const count = (n, noun) => `${n.toLocaleString()} ${noun}${n === 1 ? '' : 's'}`;
const oneLine = text => text.trim().replace(/\s+/gu, ' ');
// Same count as "You copied" (desktop/capture.js): some languages put no spaces between words.
const segmenter = typeof Intl.Segmenter === 'function' && new Intl.Segmenter(undefined, { granularity: 'word' });
function countWords(text) {
  const spaced = text.split(/\s+/u).filter(Boolean).length;
  if (!segmenter || !/[\u3040-\u30ff\u3400-\u9fff\u0e00-\u0e7f]/u.test(text)) return spaced;
  return Math.max(spaced, [...segmenter.segment(text.slice(0, 20_000))].filter(part => part.isWordLike).length);
}

// --- The draft trace: the user's text drawn as lines, one stroke per sentence. ---
// Chinese, Japanese and Korean characters are about twice as wide as Latin letters.
const WIDE = /[\u1100-\u11ff\u2e80-\u9fff\uac00-\ud7af\uf900-\ufaff\uff00-\uff60]/gu;
const widthOf = text => { const line = oneLine(text); return line.length + (line.match(WIDE)?.length || 0); };
// Text copied from a PDF breaks at the end of every printed line; that does not end a sentence.
const joinLines = text => text.replace(/([^\s.!?。！？:：])[^\S\n]*\n[^\S\n]*(?=\S)/gu, '$1 ');
// In a very long draft one stroke already stands for several sentences, so finding each one is wasted work.
const split = text => text.length > VERY_LONG ? text.match(/[^]{1,700}/gu) : sentencesOf(joinLines(text)).map(s => s.text);

function strokesOf(text, windows) {
  const all = [];
  const add = (part, kind, passage) => {
    if (part.trim()) for (const s of split(part)) { if (s.trim()) all.push({ kind, passage, size: widthOf(s), ends: /\n\s*$/.test(s) }); }
    else if (all.length && part.includes('\n')) all.at(-1).ends = true;
  };
  let at = 0;
  for (const w of windows) { add(text.slice(at, w.start), 'unread'); add(text.slice(w.start, w.end), w.kind + (isMixed(w) ? ' mixed' : ''), w.index); at = w.end; }
  add(text.slice(at), 'unread');
  const every = Math.ceil(all.length / MAX_BARS), merged = [];
  for (const s of all) {
    const last = merged.at(-1);
    if (last && last.count < every && last.kind === s.kind && (last.passage === s.passage || windows.length > MAX_BARS / 2)) { last.size += s.size; last.ends = s.ends; last.count++; }
    else merged.push({ ...s, count: 1 });
  }
  return merged;
}
// Before the paste only the length is known, so the outline follows the rhythm of ordinary sentences.
const RHYTHM = [96, 61, 128, 84, 149, 52, 110, 73];
function outlineOf(words) {
  if (!words) return [30, 30, 19].map(size => ({ kind: 'outline', size, ends: true }));
  const strokes = [], length = words * 5.7, grow = Math.max(1, length / 94 / 150);
  for (let left = length, i = 0; left > 0; i++) { const size = Math.min(left, RHYTHM[i % 8] * grow); strokes.push({ kind: 'outline', size, ends: i % 6 === 4 }); left -= size; }
  return strokes;
}
// Fill lines the way text fills a page. Short drafts get a few heavy lines, long ones many fine ones.
function layOut(strokes, most) {
  const total = strokes.reduce((n, s) => n + s.size, 0), goal = Math.max(2, Math.min(16, most, Math.max(3, Math.round(1.4 * Math.log2(total || 1) - 6))));
  const paragraphs = strokes.filter(s => s.ends).length <= Math.max(3, goal / 2);
  for (let width = total / goal; ; width *= 1.06) {
    const lines = [{ strokes: [], rest: width }]; let done = 0;
    const next = () => { if (lines.at(-1).strokes.length) lines.push({ strokes: [], rest: width }); };
    for (const s of strokes) {
      for (let left = s.size; left > 0;) {
        // A sentence that wraps never leaves a crumb behind on either line.
        const line = lines.at(-1), take = left - line.rest < width * .06 ? left : line.rest;
        line.strokes.push({ kind: s.kind, passage: s.passage, size: take, first: left === s.size, last: take === left, at: done / total });
        left -= take; done += take; line.rest -= take;
        if (line.rest < width * .06) { line.rest = 0; next(); }
      }
      if (paragraphs && s.ends) next();
    }
    if (!lines.at(-1).strokes.length) lines.pop();
    if (lines.length <= goal || width >= total) return lines;
  }
}

const Lines = React.memo(function Lines({ strokes, className = '', again, pointed, onPoint, onPick }) {
  const box = useRef(null), [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const measure = () => setHeight(box.current?.clientHeight || 0); measure();
    const watch = new ResizeObserver(measure); watch.observe(box.current); return () => watch.disconnect();
  }, []);
  const lines = useMemo(() => height ? layOut(strokes, Math.floor(height / 8)) : NONE, [strokes, height]);
  // Whole pixels keep every line equally thick.
  const pitch = Math.max(4, Math.min(28, Math.floor(height / (lines.length || 1))));
  const thick = share => { const px = Math.max(2, Math.round(pitch * share)); return `${px + (pitch - px) % 2}px`; };
  const passage = e => e.target.dataset?.passage === undefined ? null : Number(e.target.dataset.passage);
  return <div ref={box} className={`draft-trace ${className} ${pointed != null ? 'is-pointing' : ''} ${onPick ? 'can-open' : ''}`} aria-hidden="true" onMouseOver={onPoint && (e => onPoint(passage(e)))} onMouseLeave={onPoint && (() => onPoint(null))} onClick={onPick && (e => passage(e) !== null && onPick(passage(e)))} style={{ '--pitch': pitch + 'px', '--heavy': thick(.6), '--middle': thick(.4), '--fine': thick(.18), '--plain': thick(.34) }}>
    {lines.map((line, i) => <div key={i}>{line.strokes.map((s, j) => <i key={j} data-passage={s.passage} className={[s.kind, s.first && 'first', s.last && 'last', again?.has(s.passage) && 'again', pointed != null && pointed === s.passage && 'on'].filter(Boolean).join(' ')} style={{ flexGrow: s.size, '--at': s.at }} />)}{line.rest > 0 && <b style={{ flexGrow: line.rest }} />}</div>)}
  </div>;
});
export function DraftTrace({ text, windows = NONE, reading, ...rest }) {
  const strokes = useMemo(() => strokesOf(text, windows), [text, windows]);
  return <Lines strokes={strokes} className={reading ? 'is-reading' : ''} {...rest} />;
}
function Outline({ words }) { const strokes = useMemo(() => outlineOf(words), [words]); return <Lines strokes={strokes} />; }

function Notice({ role = 'status', children, action }) {
  return <div className="popup-notice" role={role}><CircleAlert size={18} aria-hidden="true" /><p>{children}</p>{action}</div>;
}

// How sure the result is, in one sentence. A striped swatch ties "inconclusive" to the striped lines above it.
function Certainty({ result, windows, checking, again }) {
  const reread = windows.filter(w => w.crossCheck), mixed = reread.filter(isMixed).length, check = result.traceCrossCheck;
  const unsure = windows.filter(w => !/^high$/i.test(w.confidence || '')).length;
  const [icon, words] = checking?.running ? [<LoaderCircle size={17} className="spin" />, <>Re-reading {again?.size ? count(again.size, 'passage') : 'passages'} to see if this holds <Elapsed since={checking.startedAt} /></>]
    : checking?.error ? [<CircleAlert size={17} />, <><strong>Could not double-check.</strong> {checking.error}</>]
    : mixed ? [<i className="popup-mark mixed" />, <><strong>{count(mixed, 'passage')} {mixed === 1 ? 'is' : 'are'} inconclusive.</strong> {mixed === 1 ? 'It' : 'They'} came out differently when read on {mixed === 1 ? 'its' : 'their'} own.</>]
    : reread.length ? [<Check size={17} />, 'The result held when passages were read on their own.']
    : check?.tooShort?.length ? [<Info size={17} />, 'Too short to double-check, so this rests on one reading.']
    : check && windows.length ? [<Check size={17} />, 'No passage was doubtful enough to need a second reading.']
    : [<Info size={17} />, !windows.length ? 'Based on one reading.' : unsure ? `Based on one reading. Pangram is less sure about ${unsure === windows.length ? 'it' : `${unsure} of ${count(windows.length, 'passage')}`}.` : 'Based on one reading, with high confidence.'];
  return <p className="popup-sure" role="status"><span aria-hidden="true">{icon}</span><span>{words}</span></p>;
}

function Waiting({ phase, since }) {
  const [slow, setSlow] = useState(false);
  useEffect(() => { const timer = setTimeout(() => setSlow(true), 20000); return () => clearTimeout(timer); }, []);
  return <p className="popup-sure" role="status"><span aria-hidden="true"><LoaderCircle size={17} className="spin" /></span><span>{/^Submitting/.test(phase) ? 'Sending your text to Pangram' : slow ? 'Still waiting for Pangram to answer' : 'Pangram is reading your text'} <Elapsed since={since} /></span></p>;
}

// Nothing can be checked without a key, so it is asked for right here and not in another window.
function KeyForm({ problem, focus, onKey }) {
  const [value, setValue] = useState(''), [state, setState] = useState({});
  async function submit(e) {
    e.preventDefault(); setState({ saving: true });
    try { await onKey(value); } catch (error) { setState({ error: plainError(error) }); }
  }
  const wrong = state.error || (/rejected/i.test(problem) && problem);
  return <form className="key-form" onSubmit={submit}>
    <label htmlFor="popup-key">Pangram API key</label>
    <div><input id="popup-key" type="password" autoFocus={focus} autoComplete="off" spellCheck={false} placeholder="Paste your key" value={value} onChange={e => setValue(e.target.value)} /><button className="button primary" disabled={state.saving || !value.trim()}>{state.saving ? 'Checking…' : 'Save key'}</button></div>
    <p role={wrong ? 'alert' : undefined}>{wrong || 'You only do this once. It stays on this computer.'}</p>
    <a href="https://www.pangram.com/" target="_blank" rel="noreferrer">Get a key from Pangram</a>
  </form>;
}

export default function Popup({ text, copied, busy, phase, error, status, result, windows, checking, depth, depths, onDepth, editorRef, onType, onPaste, onAnalyze, onStop, onReplace, onCopy, onExpand, onPassage, onKey, watchProblem, watch, onWatch, onHide, toast, startedAt, flagged }) {
  const stage = result ? 'result' : busy ? 'reading' : 'paste', head = useRef(null), [pointed, setPointed] = useState(null), words = useMemo(() => countWords(text), [text]);
  const again = useMemo(() => checking?.running && result ? new Set(crossCheckPlan(result.text, windows).checked) : null, [checking?.running, result, windows]);
  // The box that had the cursor is gone, so put it on the headline: it is read aloud, and Tab goes on to the buttons.
  useEffect(() => { setPointed(null); if (stage !== 'paste' && document.activeElement === document.body) head.current?.focus({ preventScroll: true }); }, [stage]);
  const key = navigator.platform.startsWith('Mac') ? '⌘' : 'Ctrl', waiting = copied && !copied.blocked && !text, blocked = copied?.blocked;
  // Text left in the box, typed or from a check that was stopped, would swallow the next paste.
  const unfinished = blocked && stage === 'paste' && text.trim();
  const problem = error || (status?.connected === false && !result ? status.error : ''), needsKey = /API key/i.test(problem);
  const setup = stage === 'paste' && needsKey && !text && !copied;
  // Some desktops show the popup without giving it the keyboard. Say so, rather than let the paste land in another app.
  const [away, setAway] = useState(false);
  useEffect(() => {
    let timer; const look = () => { clearTimeout(timer); if (document.hasFocus()) setAway(false); else timer = setTimeout(() => setAway(true), 700); };
    look(); window.addEventListener('focus', look); window.addEventListener('blur', look);
    return () => { clearTimeout(timer); window.removeEventListener('focus', look); window.removeEventListener('blur', look); };
  }, []);
  const kinds = result ? KINDS.filter(([id, field]) => result[field] > 0 || windows.some(w => w.kind === id)) : NONE;
  const quoted = pointed !== null && windows.find(w => w.index === pointed);
  const unread = result && windows.length > 0 && (analysisCoverage(result.text, windows) < .995 || windows.some(w => w.kind === 'unknown'));
  return <main className={`popup ${blocked ? 'has-notice' : ''}`}>
    <header><strong className="popup-brand">trace</strong>{watch !== undefined && <button className="popup-switch" role="switch" aria-checked={watch} aria-label="Popups when I copy writing" title={watch ? 'Trace pops up when you copy writing' : 'Trace stays hidden when you copy'} onClick={() => onWatch(!watch)}>Popups<i aria-hidden="true" /></button>}<button onClick={onExpand}>Full window</button><button onClick={onHide}>Hide <kbd>Esc</kbd></button></header>
    {blocked && <Notice action={unfinished && <button className="button" onClick={onReplace}>Replace draft</button>}>{unfinished ? <><strong>{blocked === 'draft' ? 'You have an unfinished draft here.' : 'Your last text is still here.'}</strong> Replace it to check the {count(copied.words, 'word')} you just copied.</> : busy ? 'Still checking the last text. Paste the new one when this finishes.' : 'Ready. Paste your new text now.'}</Notice>}
    {stage === 'result' ? <section key="result">
      <div className="popup-body">
        <h1 ref={head} tabIndex={-1}>{result.headline || result.prediction_short || 'Analysis complete'}</h1>
        {result.prediction && <p className="popup-lead">{result.prediction}</p>}
        <div className="sheet"><DraftTrace text={result.text} windows={windows} again={again} pointed={pointed} onPoint={windows.length ? setPointed : undefined} onPick={onPassage} /></div>
        <p className="popup-caption" aria-hidden="true">{quoted ? `“${oneLine(quoted.text).slice(0, 140)}”` : windows.length ? 'Your text, line by line. Point at a line to read it.' : 'Pangram did not mark separate passages.'}</p>
        {(kinds.length > 0 || unread) && <ul className="popup-key">{kinds.map(([id, field, label]) => <li key={id}><i className={`popup-mark ${id}`} aria-hidden="true" />{validFraction(result[field]) === null ? `${label}, share not returned` : <span><strong>{formatPercent(result[field])}</strong> {label}</span>}</li>)}{unread && <li><i className="popup-mark unread" aria-hidden="true" />Not classified</li>}</ul>}
        <Certainty {...{ result, windows, checking, again }} />
      </div>
      <footer><div><button className="button primary" onClick={onExpand}>{windows.length ? 'See every passage' : 'See the full result'}</button>{flagged > 0 && <button className="button" onClick={onCopy}>{/^Copied/.test(toast) ? <Check size={16} /> : <Copy size={16} />}Copy edit prompt</button>}</div>
        {(flagged > 0 || toast) && <p className={`popup-small ${toast ? 'is-done' : 'popup-hint'}`} role="status">{toast || 'The edit prompt tells an assistant what to revise.'}</p>}</footer>
    </section> : stage === 'reading' ? <section key="reading">
      <div className="popup-body">
        <h1 ref={head} tabIndex={-1}>Reading {count(words, 'word')}</h1>
        <p className="popup-lead popup-opening">“{oneLine(text.slice(0, 400)).slice(0, 140)}”</p>
        <div className="sheet"><DraftTrace text={text} reading /></div>
        <Waiting phase={phase} since={startedAt} />
      </div>
      <footer><div><button className="button" onClick={onStop}>Stop waiting</button><p className="popup-small">Stopping does not cancel the charge.</p></div></footer>
    </section> : setup ? <section key="setup">
      <div className="popup-body">
        <h1>Connect Pangram</h1>
        <p className="popup-lead">Trace checks writing through your own Pangram account. Add your key and it is ready.</p>
        <KeyForm problem={problem} onKey={onKey} focus />
        <h2>Then, any time</h2>
        <ol className="popup-steps"><li>Copy 40 or more words in any app.</li><li>{watch === false ? 'Open Trace.' : 'This window appears by itself.'}</li><li>Press {key} V, and the check starts.</li></ol>
        {watchProblem && <Notice>{watchProblem}</Notice>}
      </div>
    </section> : <section key="paste">
      <div className="popup-body">
        <h1>{waiting ? `You copied ${count(copied.words, 'word')}` : needsKey && text ? 'Add your key to check this' : error && text ? 'This was not checked' : text ? 'Your draft' : 'Check some writing'}</h1>
        {needsKey ? <KeyForm problem={problem} onKey={onKey} />
          : problem ? <Notice role="alert" action={/credits/i.test(problem) && <a className="button" href="https://www.pangram.com/pricing" target="_blank" rel="noreferrer">Get credits</a>}>{problem}</Notice>
          : <p className="popup-lead">{waiting ? (away ? 'Click here, then paste. The check starts by itself.' : 'Paste here and the check starts by itself.') : text ? `${count(words, 'word')}, not checked yet.` : 'Paste 40 or more words and the check starts by itself.'}</p>}
        {watchProblem && !waiting && !problem && !blocked && <Notice>{watchProblem}</Notice>}
        <div className="sheet paste-box">
          <textarea ref={editorRef} aria-label="Text to analyze" value={text} onPaste={onPaste} onChange={e => onType(e.target.value)} spellCheck={false} />
          {!text && <div className="paste-hint" aria-hidden="true"><Outline words={waiting ? copied.words : 0} />{!needsKey && <span><kbd>{key}</kbd><kbd>V</kbd></span>}</div>}
        </div>
        <fieldset className="popup-depth"><legend>How closely to check</legend>{depths.map(([id, label]) => <label key={id}><input type="radio" name="popup-depth" checked={depth === id} onChange={() => onDepth(id)} /><span>{label}</span></label>)}</fieldset>
        <p className="popup-small popup-cost">{depth === 'thorough' ? 'Reads your text, then reads doubtful passages again on their own. Usually costs 2–4 times as much.' : 'Reads your text once.'}</p>
      </div>
      {text.trim() && !needsKey && <footer><div><button className="button primary" onClick={onAnalyze}>{error ? 'Try again' : 'Analyze text'}</button></div></footer>}
    </section>}
  </main>;
}
