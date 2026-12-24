import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { Plus, Upload, Download, Copy, Check, X, LoaderCircle, FileText, RefreshCw, ChevronRight, Minimize2 } from 'lucide-react';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/dm-sans/700.css';
import './style.css';
import { wordCount, segments, passageNotes, assistanceScore, documentScore, needsReview, feedbackBlock, validFraction, crossCheckPlan, collectReadings, enrichPassages } from './analysis';
import { historyStore } from './history';
import AnalysisWorkspace, { Elapsed, isInconclusive, passageLabel, passageMark } from './AnalysisWorkspace';
import Settings, { WATCH_PROBLEMS } from './Settings';
import Popup from './Popup';
import './glass.css';

const SAMPLE = `I used to measure my mornings by the walk to the corner bakery. It takes seven minutes if I catch the light, nine if I stop to say hello to the dog that watches from the second-floor window. Last Tuesday, the owner told me she had started baking an hour earlier because the construction crew down the street kept arriving before the bread was ready.\n\nIn today's rapidly evolving landscape, local businesses play a crucial role in fostering vibrant communities. They serve as essential hubs of economic activity, creating opportunities for meaningful connections and contributing to the unique tapestry of neighborhood life. By leveraging innovative strategies and embracing the needs of their customers, these establishments can unlock their full potential and drive sustainable growth.\n\nI don't know if the bakery has a strategy. I know the owner remembers my order, and that when my father visited in October, she put an extra roll in the bag. Those are small things. They're also the reason I walk past two chain cafés to get there.`;
const categories = [['ai', 'fraction_ai', 'AI-generated'], ['assisted', 'fraction_ai_assisted', 'AI-assisted'], ['human', 'fraction_human', 'Human-written']];
const money = (value, digits = 4) => typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)) ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: digits }).format(Number(value)) : 'Unavailable';
const when = value => new Date(value).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
const LABEL_HELP = [['ai', 'AI-generated', 'Reads as written by AI.'], ['assisted', 'AI-assisted', 'Reads as a person’s writing with AI edits or additions.'], ['human', 'Human-written', 'Reads as a person’s own writing.'], ['mixed', 'Inconclusive', 'Second readings disagreed, so no label is safe.']];

const DEPTHS = [['thorough', 'Thorough', 'Reads your text, then re-reads doubtful passages on their own. Usually 2–4 times the credits.'], ['quick', 'Quick', 'Reads your text once.']];
const savedDepth = () => { try { return localStorage.getItem('trace-depth') === 'quick' ? 'quick' : 'thorough'; } catch { return 'thorough'; } };
// Present only in the desktop app; see desktop/preload.cjs.
const desktop = window.trace;
if (desktop) document.documentElement.classList.add('glass');
const titleFrom = value => value.trim().split(/\s+/u).slice(0, 7).join(' ').slice(0, 60) || 'Untitled document';
const blockedText = (copied, busy) => copied.blocked === 'draft' ? 'You have an unfinished draft here.' : busy ? 'Still checking the last text. Paste the new one when this finishes.' : 'Ready. Paste your new text now.';
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function request(url, options = {}, signal) {
  const response = await fetch(url, { ...options, signal: signal && options.timeout !== 0 ? AbortSignal.any([signal, AbortSignal.timeout(50000)]) : signal });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(data.error || 'The request failed. Please try again.'), { status: response.status });
  return data;
}
const post = body => ({ method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
// The task is already paid for, so a brief outage or rate limit must not throw its result away.
async function poll(url, isDone, { every, limit, signal, onWait }) {
  const deadline = Date.now() + limit; let failures = 0;
  while (Date.now() < deadline) {
    await pause(every); signal.throwIfAborted();
    let data;
    try { data = await request(url, {}, signal); failures = 0; }
    catch (e) { if (signal.aborted || (e.status && e.status !== 429 && e.status < 500) || ++failures > 4) throw e; continue; }
    if (isDone(data)) return data;
    onWait?.(data);
  }
  throw new Error('Pangram is taking longer than expected. Try again shortly.');
}

const labelHelp = <dl className="label-help">{LABEL_HELP.map(([id, label, help]) => <div key={id}><dt><i className={`swatch ${id}`} />{label}</dt><dd>{help}</dd></div>)}</dl>;

function App() {
  const [text, setText] = useState(''), [title, setTitle] = useState('Untitled document');
  const [result, setResult] = useState(null), [edit, setEdit] = useState(true), [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false), [phase, setPhase] = useState(''), [error, setError] = useState('');
  const [status, setStatus] = useState(null), [history, setHistory] = useState([]), [view, setView] = useState('checker');
  const [historyError, setHistoryError] = useState(''), [sourceBusy, setSourceBusy] = useState(false), [sourceResult, setSourceResult] = useState(null);
  const [threshold, setThreshold] = useState(.5), [model, setModel] = useState('auto'), [toast, setToast] = useState('');
  const [credits, setCredits] = useState(null), [creditError, setCreditError] = useState(''), [creditBusy, setCreditBusy] = useState(false), [showCredits, setShowCredits] = useState(false);
  const [resultView,setResultView]=useState('analysis'),[activeId,setActiveId]=useState(null),[annotations,setAnnotations]=useState({}),[saveStatus,setSaveStatus]=useState('');
  const [confirmClear,setConfirmClear]=useState(false),[historyQuery,setHistoryQuery]=useState(''),[historySort,setHistorySort]=useState('newest');
  const [depth,setDepth]=useState(savedDepth),[jobs,setJobs]=useState({});
  const saveQueue=useRef(Promise.resolve()),historyRef=useRef([]),activeRef=useRef(null),jobControls=useRef({});
  const [checkNext,setCheckNext]=useState(false),[mode,setMode]=useState('full'),[copied,setCopied]=useState(null),[settings,setSettings]=useState(null);
  const editorRef=useRef(null),startedRef=useRef(0),pastedRef=useRef(null),onCopiedRef=useRef(null);
  activeRef.current=activeId;
  const updateHistory=change=>{historyRef.current=change(historyRef.current);setHistory(historyRef.current);};
  const persist=entry=>saveQueue.current=saveQueue.current.catch(()=>{}).then(()=>historyStore('put',entry));
  const upload = useRef(), controller = useRef(null), generation = useRef(0), feedbackRef = useRef();
  const words = wordCount(text), windows = useMemo(()=>result ? enrichPassages(segments(result.text, result.windows), result) : [],[result]);
  const flagged = windows.filter(w => needsReview(w, threshold)), picked = windows.find(w => w.index === selected);
  const feedback = result ? feedbackBlock(title, windows, threshold) : '';
  const models = ['default', ...(status?.models || []).filter(m => typeof m === 'string' && m !== 'default')];
  const visibleHistory=history.filter(h=>h.title.toLowerCase().includes(historyQuery.trim().toLowerCase())).sort((a,b)=>historySort==='title'?a.title.localeCompare(b.title):historySort==='words'?wordCount(b.result.text)-wordCount(a.result.text):historySort==='oldest'?a.result.traceAnalyzedAt.localeCompare(b.result.traceAnalyzedAt):b.result.traceAnalyzedAt.localeCompare(a.result.traceAnalyzedAt));
  function updateReview(index,patch){
    const next={...annotations,[index]:{...annotations[index],...patch}};
    setAnnotations(next);
    if(!activeId)return;
    const entry={id:activeId,title,result:{...(historyRef.current.find(h=>h.id===activeId)?.result||result),traceReview:next}};
    updateHistory(items=>items.map(h=>h.id===activeId?entry:h));setSaveStatus('Saving review…');
    const gen=generation.current;
    persist(entry).then(()=>{if(gen===generation.current)setSaveStatus(`Review saved ${desktop?'on this computer':'in this browser'}.`);}).catch(()=>{if(gen===generation.current)setSaveStatus('Could not save review. Export the report to keep your notes.');});
  }

  // Deeper work finishes later, possibly after another document is opened, so results are saved by analysis ID.
  function commit(id,patch){
    const saved=historyRef.current.find(h=>h.id===id);
    if(!saved)return;
    const entry={...saved,result:{...saved.result,...patch}};
    updateHistory(items=>items.map(h=>h.id===id?entry:h));
    if(activeRef.current===id)setResult(entry.result);
    persist(entry).catch(()=>setHistoryError('This analysis could not be saved locally. Download the report to keep it.'));
  }
  async function runJob(kind,id,work){
    const key=`${kind}:${id}`;
    if(jobControls.current[key])return;
    const control=jobControls.current[key]=new AbortController(),show=state=>setJobs(all=>({...all,[key]:state}));
    show({running:true,startedAt:Date.now()});
    try{await work(control.signal,detail=>show({running:true,startedAt:Date.now(),...detail}));show(null);}
    catch(e){show(control.signal.aborted?null:{error:e.name==='TimeoutError'?'The local server took too long to respond. Please try again.':e.message});}
    finally{delete jobControls.current[key];refreshCredits();}
  }
  const stopJob=kind=>jobControls.current[`${kind}:${activeId}`]?.abort();
  const crossCheck=(id,completed)=>runJob('check',id,async(signal,show)=>{
    const plan=crossCheckPlan(completed.text,segments(completed.text,completed.windows)),startedAt=Date.now();
    let items=[];
    if(plan.items.length){
      show({startedAt,passages:plan.checked.length,total:plan.items.length});
      const {token}=await request('/api/crosscheck',post({items:plan.items,model:completed.traceModel||'default'}),signal);
      ({items}=await poll('/api/crosscheck/'+token,data=>data.done,{every:2500,limit:600000,signal,onWait:data=>show({startedAt,passages:plan.checked.length,total:plan.items.length,completed:data.completed})}));
    }
    const traceCrossCheck={checkedAt:new Date().toISOString(),...collectReadings(plan,items)};
    if(plan.items.length&&!Object.keys(traceCrossCheck.readings).length)throw new Error('Pangram returned no usable readings. The first reading is unchanged.');
    commit(id,{traceCrossCheck});
  });
  const thinkThroughEdits=()=>runJob('notes',activeId,async signal=>{
    const id=activeId;
    const notes=await request('/api/notes',{...post({title,text:result.text,passages:windows.map(w=>({index:w.index,text:w.text}))}),timeout:0},signal);
    commit(id,{traceNotes:{...notes,createdAt:new Date().toISOString()}});
  });
  function chooseDepth(value){setDepth(value);try{localStorage.setItem('trace-depth',value);}catch{}}

  async function refreshCredits() {
    setCreditBusy(true); setCreditError('');
    try {
      const response = await fetch('/api/credits', { signal: AbortSignal.timeout(50000) });
      if (!response.headers.get('content-type')?.includes('application/json')) throw new Error('The local server needs a restart to load credit tracking. Stop it, then run npm run dev again.');
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Could not load API credit balance.');
      setCredits({ ...data, checkedAt: new Date().toLocaleTimeString() });
    } catch (e) { setCredits(null); setCreditError(e.message); }
    finally { setCreditBusy(false); }
  }
  useEffect(() => {
    refreshStatus();
    return () => controller.current?.abort();
  }, []);
  useEffect(() => {
    historyStore('getAll').then(saved => updateHistory(current => [...new Map([...saved, ...current].map(h => [h.id, h])).values()].sort((a, b) => b.result.traceAnalyzedAt.localeCompare(a.result.traceAnalyzedAt))))
      .catch(() => setHistoryError('Browser history storage is unavailable. New results will stay in memory until reload.'));
  }, []);
  function refreshStatus() {
    fetch('/api/status').then(r => r.json()).then(setStatus).catch(() => setStatus({ connected: false, error: 'Could not connect to the local server.' }));
    refreshCredits();
  }
  async function saveSettings(change) {
    setSettings(await desktop.save(change));
    if (!change.keys) return;
    // Try the key now, so a wrong one is not discovered later in the middle of a check.
    const checked = await fetch('/api/status').then(r => r.json()); setStatus(checked); refreshCredits();
    if (change.keys.pangram && !checked.connected) throw new Error(checked.error);
  }
  // Text that could not be checked for want of a key is checked as soon as there is one.
  async function saveKey(value) { const waiting = error && text.trim(); await saveSettings({ keys: { pangram: value } }); if (waiting) setCheckNext(true); else setError(''); }
  useEffect(() => { if (checkNext && status?.connected) { setCheckNext(false); analyze(); } }, [checkNext, status]);
  // Something was copied in another app: make the box ready for one paste, without losing work in progress.
  onCopiedRef.current = message => {
    setView('checker');
    if (busy) { setCopied({ ...message, blocked: 'busy' }); return; }
    if (text.trim() && !result && text !== pastedRef.current) { setCopied({ ...message, blocked: 'draft' }); return; }
    reset(); setCopied(message);
    requestAnimationFrame(() => editorRef.current?.focus());
  };
  useEffect(() => {
    if (!desktop) return;
    const copying = () => desktop.copying(); document.addEventListener('copy', copying); document.addEventListener('cut', copying);
    const stop = [() => { document.removeEventListener('copy', copying); document.removeEventListener('cut', copying); }, desktop.onCopied(message => onCopiedRef.current(message)), desktop.onMode(setMode), desktop.onSettings(setSettings)];
    desktop.settings().then(setSettings);
    desktop.ready().then(({ mode, message }) => { setMode(mode); if (message) onCopiedRef.current(message); });
    return () => stop.forEach(off => off());
  }, []);
  useEffect(() => {
    document.documentElement.classList.toggle('compact', mode === 'popup');
    if (mode !== 'popup') return;
    const escape = e => { if (e.key === 'Escape') desktop.hide(); };
    window.addEventListener('keydown', escape); return () => window.removeEventListener('keydown', escape);
  }, [mode]);
  // Closing Trace quits it, unless that would lose something: a check that is running, or text and sources that are not in the history.
  const unsaved = busy || sourceBusy || !!sourceResult || (!result && !!text.trim()) || Object.values(jobs).some(job => job?.running);
  useEffect(() => {
    if (!desktop) return;
    let current = true;
    if (unsaved) desktop.unsaved(true); else saveQueue.current.catch(() => {}).then(() => { if (current) desktop.unsaved(false); });
    return () => { current = false; };
  }, [unsaved]);
  function editText(value) { generation.current++; setActiveId(null); setText(value); setResult(null); setSourceResult(null); setSelected(null); setError(''); }
  function replaceDraft() { const { words: count } = copied; reset(); setCopied({ words: count }); requestAnimationFrame(() => editorRef.current?.focus()); }
  // In the popup a paste counts wherever the cursor is, even while the last result is showing.
  const popupPaste = useRef(null);
  popupPaste.current = e => { if (mode === 'popup' && !busy && (result || !text.trim()) && !/^(TEXTAREA|INPUT)$/.test(e.target.tagName)) pasteToCheck(e, true); };
  useEffect(() => { if (!desktop) return; const paste = e => popupPaste.current(e); document.addEventListener('paste', paste); return () => document.removeEventListener('paste', paste); }, []);
  // Coming back to the popup should always leave it ready for a paste.
  useEffect(() => {
    if (mode !== 'popup') return;
    const ready = () => { if (document.activeElement === document.body) editorRef.current?.focus(); };
    ready(); window.addEventListener('focus', ready); return () => window.removeEventListener('focus', ready);
  }, [mode, result, busy]);
  useEffect(() => { if (settings) document.documentElement.style.setProperty('--solid', settings.solid); }, [settings]);
  function pasteToCheck(e, anywhere = false) {
    const value = e.clipboardData.getData('text/plain');
    // Only a whole text pasted into an empty box starts a paid check. Anything else is ordinary editing.
    if (!desktop || !value.trim() || (text.trim() && !anywhere)) return;
    const enough = wordCount(value) >= 40;
    if (!enough && !anywhere) return;
    e.preventDefault();
    if (result && value === pastedRef.current) { setToast('This is the text you just checked.'); return; }
    const name = titleFrom(value);
    if (anywhere) reset();
    pastedRef.current = value; setCopied(null); setText(value); setTitle(name);
    if (enough) analyze(value, name); else requestAnimationFrame(() => editorRef.current?.focus());
  }
  async function removeHistory(id) {
    try { await saveQueue.current; await historyStore('delete', id); updateHistory(h => h.filter(item => item.id !== id)); if(activeId===id)setActiveId(null); }
    catch { setHistoryError('Could not delete this saved analysis. Please try again.'); }
  }
  async function clearHistory() {
    try { await saveQueue.current; await historyStore('clear'); updateHistory(() => []); setActiveId(null); setHistoryError(''); }
    catch { setHistoryError('Could not clear saved history. Please try again.'); }
  }
  // The sidebar scrolls by itself, so show the answer to a paid source check instead of leaving it out of sight.
  useEffect(() => { const section = document.getElementById('source-check'); if (sourceResult && section) section.parentElement.scrollTop = section.offsetTop; }, [sourceResult]);
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(''), 3500); return () => clearTimeout(timer); }, [toast]);
  function cancel() { controller.current?.abort(); generation.current++; setBusy(false); refreshCredits(); }
  function reset() { if (busy) cancel(); setCopied(null); generation.current++; setActiveId(null); setAnnotations({}); setSaveStatus(''); setText(''); setTitle('Untitled document'); setResult(null); setSourceResult(null); setSelected(null); setError(''); setEdit(true); setView('checker'); }
  async function checkSources() {
    if (sourceBusy || busy || words < 1) return;
    const input = text, gen = generation.current; setSourceBusy(true); setError('');
    try {
      const response = await fetch('/api/sources', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:input}),signal:AbortSignal.timeout(50000)});
      const data = await response.json(); if (!response.ok) throw new Error(data.error || 'Source checking failed.');
      if (gen === generation.current) setSourceResult(data);
    } catch(e) { if(gen === generation.current) setError(e.name === 'TimeoutError' ? 'Source checking timed out. Please try again later.' : e.message); }
    finally { setSourceBusy(false); refreshCredits(); }
  }
  async function analyze(input = text, name = title) {
    if (busy || sourceBusy || !input.trim()) return;
    const gen = ++generation.current, control = new AbortController(); controller.current = control;
    startedRef.current = Date.now(); setBusy(true); setError(''); setPhase('Submitting to Pangram…'); setSelected(null);
    const chosenModel = model === 'auto' ? (models.includes('pangram-4.1') ? 'pangram-4.1' : models.includes('pangram-4') ? 'pangram-4' : 'default') : model;
    try {
      const { token } = await request('/api/analyze', post({ text: input, model: chosenModel }), control.signal);
      setPhase('Reading the full draft…');
      const data = await poll('/api/analysis/' + token, d => ['STAGE_SUCCESS', 'STAGE_FAILED'].includes(d.stage), { every: 1800, limit: 180000, signal: control.signal });
      if (data.stage === 'STAGE_FAILED') throw new Error(data.headline || 'Pangram could not analyze this text.');
      if (gen !== generation.current) return;
      if (typeof data.text !== 'string') throw new Error('Pangram returned an incomplete result. Please try again.');
      const completed = { ...data, traceModel: chosenModel, traceAnalyzedAt: new Date().toISOString() };
      setResult(completed); setText(completed.text); setEdit(false); setResultView('analysis');setAnnotations({});setSaveStatus('');
      const mapped=segments(completed.text,completed.windows);setSelected((mapped.find(w=>needsReview(w,threshold))||mapped[0])?.index??null);
      const entry = { id: crypto.randomUUID(), title: name, result: completed };
      setActiveId(entry.id); activeRef.current = entry.id; // A double-check with nothing to re-read finishes before the next render.
      updateHistory(h => [entry, ...h]);
      persist(entry).catch(() => setHistoryError('This analysis could not be saved locally. It remains available until reload.'));
      if (depth === 'thorough') crossCheck(entry.id, completed);
    } catch (e) { if (e.name !== 'AbortError' && gen === generation.current) setError(e.message); }
    finally { if (gen === generation.current) { setBusy(false); refreshCredits(); } }
  }
  async function importFile(e) {
    const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
    if (!/\.(txt|md)$/i.test(file.name)) { setError('Choose a .txt or .md file. Paste text from other document types.'); return; }
    if (file.size > 400000) { setError('Choose a file smaller than 400 KB.'); return; }
    try {
      const value = await file.text();
      generation.current++; setActiveId(null); setText(value); setTitle(file.name.replace(/\.(txt|md)$/i, '')); setResult(null); setSourceResult(null); setSelected(null); setEdit(true); setError('');
    } catch (e) { setError(e.message); }
  }
  function download() {
      const report = { document: title, ...result, traceReview:annotations, sources: sourceResult, reviewThreshold: threshold, feedback, note: 'Review threshold filters returned passage scores; it does not change Pangram classifications.' };
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'trace-report.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function copyFeedback() {
    try { await (desktop ? desktop.copy(feedback) : navigator.clipboard.writeText(feedback)); setToast('Copied. Paste it into your writing assistant.'); }
    catch {
      if (mode === 'popup') { setToast('Could not copy. Open the full window and try again.'); return; }
      setResultView('document'); requestAnimationFrame(()=>{feedbackRef.current?.focus();feedbackRef.current?.select();}); setToast('Edit prompt selected. Press Ctrl+C or ⌘C to copy.'); }
  }
  // Below 760px the notes sit under the document, so bring them into view, and return to the passage on close.
  function openPassage(index) { setSelected(index); if (innerWidth <= 760) requestAnimationFrame(() => document.getElementById('passage-notes')?.scrollIntoView({ block: 'start' })); }
  function closePassage() { const passage = document.getElementById(`document-passage-${selected}`); setSelected(null); passage?.focus({ preventScroll: true }); if (innerWidth <= 760) passage?.scrollIntoView({ block: 'center' }); }
  function renderPassages() {
    let cursor = 0; const parts = [];
    for (const w of windows) {
      if (w.start > cursor && result.text.slice(cursor, w.start).trim()) parts.push(<div className="unmapped-text" key={'gap-' + w.index}>{result.text.slice(cursor, w.start)}</div>);
      const score = assistanceScore(w), review = needsReview(w, threshold);
      parts.push(<button id={`document-passage-${w.index}`} key={w.index} className={`passage ${passageMark(w)} ${selected === w.index ? 'selected' : ''} ${review ? 'review' : ''}`} aria-pressed={selected === w.index} onClick={() => openPassage(w.index)} aria-label={`Passage ${w.index + 1}: ${passageLabel(w)}. Show feedback.`}>
        <span className="passage-meta"><strong><i className={`swatch ${passageMark(w)}`} />{passageLabel(w)}{review && <em>Flagged</em>}</strong><span>{isInconclusive(w) ? `First read as ${w.label || 'unclassified'}` : w.crossCheck ? 'Readings agree' : `${w.confidence || 'Unspecified'} confidence`} · {score === null ? 'No score' : `Score ${score.toFixed(2)}`}</span></span>
        <span className="passage-body">{result.text.slice(w.start, w.end)}</span>
      </button>); cursor = w.end;
    }
    if (cursor < result.text.length && result.text.slice(cursor).trim()) parts.push(<div className="unmapped-text" key="tail">{result.text.slice(cursor)}</div>);
    return parts;
  }

  const needsKey = status?.connected === false && settings?.keys.pangram === false, ready = copied && !copied.blocked;
  if (mode === 'popup') return <Popup {...{ text, words, copied, busy, phase, error, status, result, windows, depth, editorRef, toast, startedAt: startedRef.current, flagged: flagged.length }} checking={jobs[`check:${activeId}`]} depths={DEPTHS} onDepth={chooseDepth} onType={editText} onPaste={pasteToCheck} onAnalyze={() => analyze()} onStop={cancel} onReplace={replaceDraft} onCopy={copyFeedback} onExpand={() => desktop.expand()} onPassage={index => { setSelected(index); setResultView('analysis'); desktop.expand(); }} onKey={saveKey} watchProblem={WATCH_PROBLEMS[settings?.watchProblem]} watch={settings?.watch} onWatch={watch => saveSettings({ watch })} onHide={() => desktop.hide()} />;
  return <>
    <header className="app-header"><a href="/" className="brand" aria-label="Trace home">trace</a>
      <nav aria-label="Main navigation">{[['checker', 'Document'], ['history', 'Saved history'], ['guide', 'How it works'], ...(desktop ? [['settings', 'Settings']] : [])].map(([id, label]) => <button key={id} className={`nav-button ${view === id ? 'active' : ''}`} aria-current={view === id ? 'page' : undefined} onClick={() => setView(id)}>{label}</button>)}</nav>
      <div className="header-account"><span className={`connection ${status?.connected ? 'ok' : ''}`}><i className={`status-dot ${status?.connected ? 'online' : ''}`} />{status === null ? 'Connecting…' : status.connected ? 'Pangram connected' : needsKey ? 'Not set up yet' : 'Not connected'}</span>{!needsKey && <button className="credit-button" onClick={() => setShowCredits(!showCredits)} aria-expanded={showCredits}><span>API balance <strong>{creditBusy && !credits ? '…' : credits ? money(credits.available_balance_usd, 2) : 'Unavailable'}</strong></span><span className="usage-summary">{credits?.usage ? `${money(credits.usage.total_cost_usd, 2)} used this month` : 'Usage unavailable'}</span></button>}{desktop && <button className="shrink-button" onClick={() => desktop.shrink()} aria-label="Small window" title="Small window"><Minimize2 size={17} /></button>}</div>
    </header>
    <main>
      {showCredits && <section className="credit-details" aria-label="API credit balance"><p><strong>Balance: {creditBusy ? 'Loading…' : credits ? money(credits.available_balance_usd) : 'Unavailable'}</strong></p>{credits && <><p>Purchased: {money(credits.purchased_balance_usd)}</p><p>Subscription: {money(credits.subscription_included_balance_usd)}</p><p>Used in {credits.usage?.month || 'this month'}: <strong>{credits.usage ? money(credits.usage.total_cost_usd) : 'Unavailable'}</strong></p>{credits.usage && <p>{credits.usage.total_requests} billable requests</p>}</>}<button className="button" onClick={refreshCredits} disabled={creditBusy}><RefreshCw size={14} className={creditBusy ? 'spin' : ''} />Refresh balance</button><p className="note">{creditError || `USD API balance from Pangram${credits ? `, checked at ${credits.checkedAt}` : ''}. Usage is for this API key in the current UTC month; balance is account-wide. Dashboard scan credits are separate.`}{credits?.usageError && ` Usage could not be loaded: ${credits.usageError}`}</p></section>}
      {view === 'checker' ? <>
        {result ? <div className="results-bar"><div><h1 title={title}>{title}</h1><p>{words.toLocaleString()} words</p></div><div className="results-tabs" role="group" aria-label="Result view"><button aria-pressed={resultView==='analysis'} onClick={()=>setResultView('analysis')}>Analysis overview</button><button aria-pressed={resultView==='document'} onClick={()=>setResultView('document')}>Document & feedback</button></div><button className="button" onClick={reset}><Plus size={17} />New document</button></div>
          : <div className="page-heading"><div><h1>{ready ? 'Paste to check' : busy ? 'Checking your draft' : 'Check your draft'}</h1><p>{ready ? `You copied ${copied.words.toLocaleString()} words. Press ${navigator.platform.startsWith('Mac') ? '⌘V' : 'Ctrl+V'} and the check starts by itself.` : busy ? 'The result opens here when Pangram has read it.' : 'Find out which passages read as AI, and what to edit.'}</p></div>{(text || busy || copied) && <button className="button" onClick={reset}><Plus size={17} />New document</button>}</div>}
        {needsKey && <section className="setup" aria-labelledby="setup-heading"><div><h2 id="setup-heading">Connect Pangram to start checking</h2><p>Trace reads your writing with Pangram, using your own account. Add your API key once and it is ready.</p></div><div><button className="button primary" onClick={() => setView('settings')}>Open Settings</button><a href="https://www.pangram.com/" target="_blank" rel="noreferrer">Get a key from Pangram</a></div></section>}
        {status?.connected === false && !needsKey && <div className="error" role="alert"><span>{status.error}</span>{desktop && <button onClick={() => setView('settings')}>Open Settings</button>}</div>}
        {copied?.blocked && <p className="error" role="status"><span>{blockedText(copied, busy)}</span>{busy ? <button aria-label="Dismiss" onClick={() => setCopied(null)}><X size={17} /></button> : copied.blocked === 'draft' && <button onClick={replaceDraft}>Replace draft</button>}</p>}
        {result&&resultView==='analysis'&&<><AnalysisWorkspace key={activeId||result.traceAnalyzedAt} result={result} windows={windows} selected={selected} onSelect={setSelected} threshold={threshold} setThreshold={setThreshold} annotations={annotations} onReviewChange={updateReview} saveStatus={saveStatus} onOpenDocument={()=>{setResultView('document');setEdit(false);requestAnimationFrame(()=>{const passage=document.getElementById(`document-passage-${selected}`);passage?.focus({preventScroll:true});passage?.scrollIntoView({block:'center'});});}} onCopy={copyFeedback} onDownload={download} checkJob={jobs[`check:${activeId}`]} notesJob={jobs[`notes:${activeId}`]} onCheck={()=>crossCheck(activeId,result)} onNotes={thinkThroughEdits} onStop={stopJob}/>{historyError&&<p className="error" role="alert">{historyError}</p>}</>}
        <div className="result-document" hidden={!!result&&resultView!=='document'}>
        <div className="workspace">
          <div className="document-column"><section className="editor-panel" aria-label="Document editor">
            <div className="editor-toolbar"><div className="title-field"><FileText size={16} /><input aria-label="Document title" value={title} maxLength={100} onChange={e => setTitle(e.target.value)} /></div><div className="editor-actions">{result && <button onClick={() => setEdit(!edit)}>{edit ? 'Show passages' : 'Edit text'}</button>}<button aria-label="Import text file" onClick={() => upload.current.click()} disabled={busy || sourceBusy}><Upload size={16} />Import</button></div></div>
            <input type="file" ref={upload} accept=".txt,.md,text/plain,text/markdown" hidden onChange={importFile} />
            <div className={`document ${!text ? 'is-empty' : ''}`}>
              {result && !edit ? <div className="document-reading">{renderPassages()}</div> : <textarea ref={editorRef} onPaste={pasteToCheck} aria-label="Text to analyze" placeholder={desktop ? 'Paste a draft and the check starts by itself, or type here…' : 'Paste or type your draft here…'} value={text} disabled={busy || sourceBusy} onChange={e => editText(e.target.value)} spellCheck={false} />}
              {!text && <div className="empty-editor"><div><button className="button" onClick={() => { setText(SAMPLE); setTitle('The corner bakery'); }}>Try an example</button><span>or import a .txt or .md file</span></div></div>}
            </div>
            {busy ? <div className="loading-progress" role="status"><LoaderCircle size={18} className="spin" /><span>{phase}</span><Elapsed since={startedRef.current} /><button className="button" onClick={cancel}>Stop waiting</button></div> : <>
            <fieldset className="depth-choice"><legend>How closely to check</legend>{DEPTHS.map(([id, label, help]) => <label key={id} className={depth === id ? 'chosen' : ''}><input type="radio" name="depth" value={id} checked={depth === id} onChange={() => chooseDepth(id)} /><span><strong>{label}</strong>{help}</span></label>)}</fieldset>
            <div className="editor-footer"><div className="document-count"><span>{words.toLocaleString()} words</span><span>{text.length.toLocaleString()} characters</span></div><button className={`button ${result ? '' : 'primary'}`} disabled={words < 1 || sourceBusy} onClick={() => analyze()}>{result ? 'Analyze again' : 'Analyze text'}</button></div></>}
          </section>
        {error && <div className="error" role="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError('')}><X size={17} /></button></div>}
        <p className="privacy-note">Analyze and Check sources send text to Pangram. Edit notes send it to Anthropic, only when you ask for them. Completed analyses are saved {desktop ? 'on this computer' : 'in this browser'}. {busy && 'Stopping the wait does not cancel a submitted Pangram task or its charge.'}</p>
        {historyError && <p className="error" role="alert">{historyError}</p>}
        {result && <section className="feedback-section"><div className="section-title"><h2>Edit prompt</h2><button className="button" onClick={download}><Download size={15} />Download report</button><button className="button primary" onClick={copyFeedback}><Copy size={15} />Copy edit prompt</button></div><p>Paste this block into your writing assistant to revise the marked passages.</p><textarea className="feedback-block" ref={feedbackRef} aria-label="Copyable feedback" value={feedback} readOnly /></section>}
          </div>
          <aside className="review-sidebar" aria-label="Results and settings">
            {result && (!picked ? <section className="detail-section"><h2>Passage notes</h2><p className="note">Select a passage in the document to see its editing notes.</p></section> : <section className="detail-section" id="passage-notes"><div className="section-title"><h2>Passage {picked.index + 1}</h2><button aria-label="Close passage details" onClick={closePassage}><X size={16} /></button></div><p className="passage-label"><i className={`swatch ${passageMark(picked)}`} />{passageLabel(picked)}</p><h3>Editing notes</h3><ol>{passageNotes(picked).map((n, i) => <li key={i}><strong>{n.title}</strong>{n.body}</li>)}</ol><details className="model-field"><summary>Detector details</summary><dl className="signal-data"><dt>AI-assistance score</dt><dd>{documentScore(picked)?.toFixed(2) ?? 'Not returned'}</dd>{picked.crossCheck && <><dt>Median of readings</dt><dd>{assistanceScore(picked)?.toFixed(2) ?? 'Not returned'}</dd></>}{typeof picked.is_humanized === 'boolean' && <><dt>Humanizer signal</dt><dd>{picked.is_humanized ? 'Detected' : 'Not detected'}</dd></>}{Array.isArray(picked.class_probabilities) && picked.class_probabilities.length === 3 && picked.class_probabilities.every(v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1) && ['Human', 'AI-assisted', 'AI-generated'].map((label, i) => <React.Fragment key={label}><dt>{label} model probability</dt><dd>{Math.round(picked.class_probabilities[i] * 100)}%</dd></React.Fragment>)}</dl><p className="note">Model signals can be wrong. A humanizer signal is Pangram’s estimate of automated rewriting.</p></details><p className="note">Editing notes describe visible writing patterns, not the reasons for Pangram’s classification.</p></section>)}
            <section className="settings-section" aria-label="Review options">{result ? <><h2>Review options</h2><label htmlFor="sensitivity">Which passages need feedback?</label><select id="sensitivity" aria-describedby="sensitivity-help" value={threshold} onChange={e => setThreshold(Number(e.target.value))}><option value="0.2">Include weaker signals</option><option value="0.5">Moderate signals and above</option><option value="0.8">Strong signals only</option></select><p className="review-count" role="status">{flagged.length} of {windows.length} passages flagged</p><p className="note" id="sensitivity-help">Changes which passages are flagged and copied. Pangram’s labels stay the same. No extra charge.</p>{!windows.length && <p className="note">Pangram returned no verifiable passage ranges.</p>}{windows.some(w => assistanceScore(w) === null) && <p className="note">Some passages have no score, so they cannot be flagged.</p>}</> : <><h2>What the labels mean</h2>{labelHelp}<p className="note">Labels are estimates, not proof.</p></>}<details className="model-field"><summary>Advanced: detection model</summary><label htmlFor="model">Model for the next analysis</label><select id="model" disabled={busy} value={model} onChange={e => setModel(e.target.value)}><option value="auto">Automatic</option>{[...new Set(models)].map(m => <option value={m} key={m}>{m === 'default' ? 'Pangram default' : m}</option>)}</select><p className="note">Each new analysis uses API credits.</p></details></section>
            <section className="detail-section" id="source-check" aria-label="Source checking"><h2>Check sources</h2><p className="note">Find matches to online text. This is a separate, paid plagiarism check.</p><button className="button source-action" onClick={checkSources} disabled={busy || sourceBusy || words < 1}>{sourceBusy && <LoaderCircle size={15} className="spin" />}{sourceBusy ? 'Checking sources…' : 'Check sources (uses credits)'}</button>{sourceResult && <><p className="review-count">{sourceResult.plagiarism_detected ? 'Potential source matches found' : 'No source matches returned'}</p><p className="note">{typeof sourceResult.percent_plagiarized === 'number' && `${sourceResult.percent_plagiarized.toFixed(1)}% of text matched. `}Review matches in context; quoted material can also match.</p>{(sourceResult.plagiarized_content || []).map((match, i) => <div className="source-match" key={i}>{/^https?:\/\//i.test(match.source_url) ? <a href={match.source_url} target="_blank" rel="noreferrer">{match.source_url}</a> : <span>Source URL unavailable</span>}<p>{match.matched_text}</p></div>)}</>}</section>
          </aside>
        </div>
        </div>
      </> : view === 'history' ? <>
        <div className="page-heading"><div><h1>Saved history</h1><p>{history.length === 1 ? '1 analysis' : `${history.length} analyses`} saved {desktop ? 'on this computer' : 'in this browser'}.</p></div>{history.length > 0 && (confirmClear ? <div className="confirm-clear" role="group" aria-label="Confirm deletion"><span>This cannot be undone.</span><button className="button" autoFocus onClick={() => setConfirmClear(false)}>Keep history</button><button className="button danger" onClick={() => { setConfirmClear(false); clearHistory(); }}>Delete {history.length === 1 ? '1 analysis' : `all ${history.length}`}</button></div> : <button className="button" onClick={() => setConfirmClear(true)}>Delete all history</button>)}</div>
        {historyError && <p className="error" role="alert">{historyError}</p>}
        {history.length>0&&<div className="history-controls"><label>Search saved documents<input aria-label="Search saved documents" type="search" value={historyQuery} onChange={e=>setHistoryQuery(e.target.value)} placeholder="Find a document…"/></label><label>Sort history<select aria-label="Sort history" value={historySort} onChange={e=>setHistorySort(e.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="title">Title A–Z</option><option value="words">Most words</option></select></label></div>}
        <div className="history-list">{!history.length ? <div className="history-empty"><h2>No analyses yet</h2><p>Completed documents will appear here.</p><button className="button" onClick={() => setView('checker')}>Open document</button></div> : visibleHistory.map(h => <div className="history-entry" key={h.id}><button className="history-row" onClick={() => { if (busy) cancel(); generation.current++; pastedRef.current = null; setActiveId(h.id);setAnnotations(h.result.traceReview||{});setSaveStatus('');setResultView('analysis');setSourceResult(null); setText(h.result.text); setTitle(h.title); setResult(h.result); setSelected(segments(h.result.text,h.result.windows)[0]?.index??null); setEdit(false); setView('checker'); setError(''); }}><FileText size={18} /><div><strong>{h.title}</strong><small>{when(h.result.traceAnalyzedAt)} · {wordCount(h.result.text).toLocaleString()} words</small></div><span className="history-result">{h.result.prediction_short}<span className="composition-bar" aria-hidden="true">{categories.filter(([, field]) => validFraction(h.result[field])).map(([id, field]) => <i key={id} className={'bar-' + id} style={{ width: h.result[field] * 100 + '%' }} />)}</span></span><ChevronRight size={16} /></button><button className="delete-history" aria-label={`Delete saved analysis ${h.title}`} onClick={() => removeHistory(h.id)}><X size={16} /></button></div>)}{history.length>0&&!visibleHistory.length&&<div className="history-empty"><p>No documents match your search.</p><button className="button" onClick={()=>setHistoryQuery('')}>Clear search</button></div>}</div><p className="note">{desktop ? 'Your history stays in Trace on this computer until you delete it.' : 'Saved only on this browser and address. Clearing site data removes history. Storage capacity depends on your browser.'}</p>
      </> : view === 'settings' ? <Settings settings={settings} onSave={saveSettings} /> : <>
        <div className="page-heading"><div><h1>How it works</h1><p>What the labels and settings mean.</p></div></div><article className="sections guide">
          {desktop && <section><h2>Copy, then paste</h2><div><p>Copy 40 or more words of prose in any app and Trace appears with an empty box. Paste, and the check starts by itself with your last Thorough or Quick choice. Checks use Pangram credits.</p><p>Trace looks at copied text only to decide whether to appear. Nothing is saved or sent until you paste. Code, short snippets and anything your password manager marks as private are ignored. </p><p>This only happens while Trace is open. Esc hides the popup until your next copy. Closing the window turns Trace off, and the Popups switch stops it from appearing while you keep it open.</p></div></section>}
          <section><h2>Labels</h2><div><p>Pangram returns a summary of the whole text and a label for each passage. A passage can hold several sentences. Text that could not be matched is shown without a label.</p>{labelHelp}</div></section>
          <section><h2>Thorough checks</h2><div><p>A detector can change its mind when a passage is read in different surroundings. A thorough check sends each passage that is not clearly human back to Pangram on its own, and in two halves when it has at least 100 words. Trace shows every reading and uses the median score. When the readings disagree, the passage is marked inconclusive.</p><p>Passages under 40 words are too short to read again, and each extra reading uses credits. Agreement means the result is repeatable, not that it is right.</p></div></section>
          <section><h2>Scores and flags</h2><div><p>Each scored passage has an AI-assistance score from 0 to 1. Passages at or above the level you choose are flagged for review. Changing the level changes only the flags. It does not change Pangram’s labels or start a new check. Passages without a score keep their label but cannot be flagged.</p></div></section>
          <section><h2>Edit notes</h2><div><p>Editing suggestions start as simple wording checks. Choose “Get edit notes” on an analysis to have Claude read the whole draft instead. This sends the draft to Anthropic and uses your own Anthropic account. Trace drops any note that does not quote the passage exactly.</p><p>Notes comment on the writing, not on who wrote it. The edit prompt collects the flagged passages and their notes, ready to paste into a writing assistant. It does not promise a lower score.</p></div></section>
          <section><h2>Accuracy</h2><div><p>Detection can make mistakes. Look at the writing, its sources and earlier drafts before drawing conclusions. Percentages are shares of the text, not the chance that a person used AI.</p></div></section>
          <section><h2>Credits and privacy</h2><div><p>The balance at the top is your Pangram API credit in US dollars, separate from the scan credits on the Pangram website. It updates after each paid request.</p><p>Checks and source checks send text to Pangram, whose data policies apply. Public report links are turned off, and finished results are saved {desktop ? 'on this computer' : 'in this browser'} until you delete them. {desktop ? 'Your keys stay on this computer.' : 'Your key stays on the server.'}</p><a href="https://docs.pangram.com" target="_blank" rel="noreferrer">Pangram API documentation</a></div></section>
        </article>
      </>}
      {!result || view !== 'checker' ? <footer className="page-footer">Detection by Pangram. Results are estimates, so read them in context.</footer> : null}
    </main>{toast && <div className="toast" role="status"><Check size={16} />{toast}</div>}
  </>;
}
createRoot(document.getElementById('root')).render(<App />);
