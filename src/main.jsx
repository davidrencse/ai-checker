import React, { useState, useEffect, useRef, useMemo } from 'react';
import { createRoot } from 'react-dom/client';
import { Plus, Upload, Download, Copy, Check, X, LoaderCircle, FileText, RefreshCw, ChevronRight } from 'lucide-react';
import '@fontsource/dm-sans/400.css';
import '@fontsource/dm-sans/500.css';
import '@fontsource/dm-sans/600.css';
import '@fontsource/dm-sans/700.css';
import './style.css';
import { wordCount, segments, recommendations, assistanceScore, needsReview, feedbackBlock, validFraction, formatPercent } from './analysis';
import { historyStore } from './history';
import AnalysisWorkspace from './AnalysisWorkspace';

const SAMPLE = `I used to measure my mornings by the walk to the corner bakery. It takes seven minutes if I catch the light, nine if I stop to say hello to the dog that watches from the second-floor window. Last Tuesday, the owner told me she had started baking an hour earlier because the construction crew down the street kept arriving before the bread was ready.\n\nIn today's rapidly evolving landscape, local businesses play a crucial role in fostering vibrant communities. They serve as essential hubs of economic activity, creating opportunities for meaningful connections and contributing to the unique tapestry of neighborhood life. By leveraging innovative strategies and embracing the needs of their customers, these establishments can unlock their full potential and drive sustainable growth.\n\nI don't know if the bakery has a strategy. I know the owner remembers my order, and that when my father visited in October, she put an extra roll in the bag. Those are small things. They're also the reason I walk past two chain cafés to get there.`;
const categories = [['ai', 'fraction_ai', 'AI-generated'], ['assisted', 'fraction_ai_assisted', 'AI-assisted'], ['human', 'fraction_human', 'Human-written']];
const money = value => typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value)) ? new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(Number(value)) : 'Unavailable';

function App() {
  const [text, setText] = useState(''), [title, setTitle] = useState('Untitled document');
  const [result, setResult] = useState(null), [edit, setEdit] = useState(true), [selected, setSelected] = useState(null);
  const [busy, setBusy] = useState(false), [phase, setPhase] = useState(''), [error, setError] = useState('');
  const [status, setStatus] = useState(null), [history, setHistory] = useState([]), [view, setView] = useState('checker');
  const [historyError, setHistoryError] = useState(''), [sourceBusy, setSourceBusy] = useState(false), [sourceResult, setSourceResult] = useState(null);
  const [threshold, setThreshold] = useState(.5), [model, setModel] = useState('auto'), [toast, setToast] = useState('');
  const [credits, setCredits] = useState(null), [creditError, setCreditError] = useState(''), [creditBusy, setCreditBusy] = useState(false), [showCredits, setShowCredits] = useState(false);
  const [resultView,setResultView]=useState('analysis'),[activeId,setActiveId]=useState(null),[annotations,setAnnotations]=useState({}),[saveStatus,setSaveStatus]=useState('');
  const [historyQuery,setHistoryQuery]=useState(''),[historySort,setHistorySort]=useState('newest');
  const saveQueue=useRef(Promise.resolve());
  const upload = useRef(), controller = useRef(null), generation = useRef(0), feedbackRef = useRef();
  const words = wordCount(text), windows = useMemo(()=>result ? segments(result.text, result.windows) : [],[result]);
  const flagged = windows.filter(w => needsReview(w, threshold)), picked = windows.find(w => w.index === selected);
  const feedback = result ? feedbackBlock(title, windows, threshold) : '';
  const pct = field => (validFraction(result?.[field]) ?? 0)*100;
  const models = ['default', ...(status?.models || []).filter(m => typeof m === 'string' && m !== 'default')];
  const visibleHistory=history.filter(h=>h.title.toLowerCase().includes(historyQuery.trim().toLowerCase())).sort((a,b)=>historySort==='title'?a.title.localeCompare(b.title):historySort==='words'?wordCount(b.result.text)-wordCount(a.result.text):historySort==='oldest'?a.result.traceAnalyzedAt.localeCompare(b.result.traceAnalyzedAt):b.result.traceAnalyzedAt.localeCompare(a.result.traceAnalyzedAt));
  function updateReview(index,patch){
    const next={...annotations,[index]:{...annotations[index],...patch}};
    setAnnotations(next);
    if(!activeId)return;
    const entry={id:activeId,title,result:{...result,traceReview:next}};
    setHistory(items=>items.map(h=>h.id===activeId?entry:h));setSaveStatus('Saving review…');
    const gen=generation.current;
    saveQueue.current=saveQueue.current.catch(()=>{}).then(()=>historyStore('put',entry)).then(()=>{if(gen===generation.current)setSaveStatus('Review saved in this browser.');}).catch(()=>{if(gen===generation.current)setSaveStatus('Could not save review. Export the report to keep your notes.');});
  }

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
    fetch('/api/status').then(r => r.json()).then(setStatus).catch(() => setStatus({ connected: false, error: 'Could not connect to the local server.' }));
    refreshCredits();
    return () => controller.current?.abort();
  }, []);
  useEffect(() => {
    historyStore('getAll').then(saved => setHistory(current => [...new Map([...saved, ...current].map(h => [h.id, h])).values()].sort((a, b) => b.result.traceAnalyzedAt.localeCompare(a.result.traceAnalyzedAt))))
      .catch(() => setHistoryError('Browser history storage is unavailable. New results will stay in memory until reload.'));
  }, []);
  async function removeHistory(id) {
    try { await saveQueue.current; await historyStore('delete', id); setHistory(h => h.filter(item => item.id !== id)); if(activeId===id)setActiveId(null); }
    catch { setHistoryError('Could not delete this saved analysis. Please try again.'); }
  }
  async function clearHistory() {
    try { await saveQueue.current; await historyStore('clear'); setHistory([]); setActiveId(null); setHistoryError(''); }
    catch { setHistoryError('Could not clear saved history. Please try again.'); }
  }
  useEffect(() => { if (!toast) return; const timer = setTimeout(() => setToast(''), 3500); return () => clearTimeout(timer); }, [toast]);
  function cancel() { controller.current?.abort(); generation.current++; setBusy(false); refreshCredits(); }
  function reset() { if (busy) cancel(); generation.current++; setActiveId(null); setAnnotations({}); setSaveStatus(''); setText(''); setTitle('Untitled document'); setResult(null); setSourceResult(null); setSelected(null); setError(''); setEdit(true); setView('checker'); }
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
  async function analyze() {
    if (busy || sourceBusy || words < 1) return;
    const gen = ++generation.current, control = new AbortController(); controller.current = control;
    setBusy(true); setError(''); setPhase('Submitting to Pangram…'); setSelected(null);
    const chosenModel = model === 'auto' ? (models.includes('pangram-4.1') ? 'pangram-4.1' : models.includes('pangram-4') ? 'pangram-4' : 'default') : model;
    const request = async (url, options = {}) => {
      const response = await fetch(url, { ...options, signal: AbortSignal.any([control.signal,AbortSignal.timeout(50000)]) }); const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'Analysis failed. Please try again.'); return data;
    };
    try {
      const { token } = await request('/api/analyze', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ text, model: chosenModel }) });
      const deadline = Date.now() + 180000; let data;
      while (Date.now() < deadline) {
        setPhase('Waiting for passage results…');
        await new Promise(resolve => setTimeout(resolve, 1800)); if (control.signal.aborted) return;
        data = await request('/api/analysis/' + token);
        if (data.stage === 'STAGE_FAILED') throw new Error(data.headline || 'Pangram could not analyze this text.');
        if (data.stage === 'STAGE_SUCCESS') break;
      }
      if (data?.stage !== 'STAGE_SUCCESS') throw new Error('Analysis timed out. Try again shortly.');
      if (gen !== generation.current) return;
      if (typeof data.text !== 'string') throw new Error('Pangram returned an incomplete result. Please try again.');
      const completed = { ...data, traceModel: chosenModel, traceAnalyzedAt: new Date().toISOString() };
      setResult(completed); setText(completed.text); setEdit(false); setResultView('analysis');setAnnotations({});setSaveStatus('');
      const mapped=segments(completed.text,completed.windows);setSelected((mapped.find(w=>needsReview(w,threshold))||mapped[0])?.index??null);
      const entry = { id: crypto.randomUUID(), title, result: completed };
      setActiveId(entry.id);
      setHistory(h => [entry, ...h]);
      saveQueue.current=saveQueue.current.catch(()=>{}).then(()=>historyStore('put', entry)).catch(() => setHistoryError('This analysis could not be saved locally. It remains available until reload.'));
    } catch (e) { if (e.name !== 'AbortError' && gen === generation.current) setError(e.message); }
    finally { if (gen === generation.current) { setBusy(false); refreshCredits(); } }
  }
  async function importFile(e) {
    const file = e.target.files?.[0]; e.target.value = ''; if (!file) return;
    if (!/\.(txt|md)$/i.test(file.name)) { setError('Choose a .txt or .md file. Paste text from other document types.'); return; }
    if (file.size > 400000) { setError('Choose a file smaller than 400 KB.'); return; }
    try {
      const value = await file.text();
      generation.current++; setText(value); setTitle(file.name.replace(/\.(txt|md)$/i, '')); setResult(null); setSourceResult(null); setSelected(null); setEdit(true); setError('');
    } catch (e) { setError(e.message); }
  }
  function download() {
      const report = { document: title, ...result, traceReview:annotations, sources: sourceResult, reviewThreshold: threshold, feedback, note: 'Review threshold filters returned passage scores; it does not change Pangram classifications.' };
    const url = URL.createObjectURL(new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }));
    const link = document.createElement('a'); link.href = url; link.download = 'trace-report.json'; link.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  async function copyFeedback() {
    try { await navigator.clipboard.writeText(feedback); setToast('Feedback copied.'); }
    catch { setResultView('document'); requestAnimationFrame(()=>{feedbackRef.current?.focus();feedbackRef.current?.select();}); setToast('Feedback selected. Press Ctrl+C or ⌘C to copy.'); }
  }
  function renderPassages() {
    let cursor = 0; const parts = [];
    for (const w of windows) {
      if (w.start > cursor && result.text.slice(cursor, w.start).trim()) parts.push(<div className="unmapped-text" key={'gap-' + w.index}>{result.text.slice(cursor, w.start)}</div>);
      const score = assistanceScore(w), review = needsReview(w, threshold);
      parts.push(<button id={`document-passage-${w.index}`} key={w.index} className={`passage ${w.kind} ${selected === w.index ? 'selected' : ''} ${review ? 'review' : ''}`} aria-pressed={selected === w.index} onClick={() => setSelected(w.index)} aria-label={`Passage ${w.index + 1}: ${w.label || 'Unclassified'}. Show feedback.`}>
        <span className="passage-meta"><strong>{w.label || 'Unclassified'}{review && <em>Review</em>}</strong><span>{w.confidence || 'Unspecified'} classification confidence · {score === null ? 'AI-assistance score unavailable' : `AI-assistance score ${score.toFixed(2)} / 1`}</span></span>
        <span className="passage-body">{result.text.slice(w.start, w.end)}</span>
      </button>); cursor = w.end;
    }
    if (cursor < result.text.length && result.text.slice(cursor).trim()) parts.push(<div className="unmapped-text" key="tail">{result.text.slice(cursor)}</div>);
    return parts;
  }

  return <>
    <header className="app-header"><a href="/" className="brand" aria-label="Trace home">trace</a>
      <nav aria-label="Main navigation">{[['checker', 'Document'], ['history', 'Saved history'], ['guide', 'How it works']].map(([id, label]) => <button key={id} className={`nav-button ${view === id ? 'active' : ''}`} aria-current={view === id ? 'page' : undefined} onClick={() => setView(id)}>{label}</button>)}</nav>
      <div className="header-account"><span className="connection"><i className={`status-dot ${status?.connected ? 'online' : ''}`} />{status === null ? 'Connecting…' : status.connected ? 'Pangram connected' : 'Connection error'}</span><button className="credit-button" onClick={() => setShowCredits(!showCredits)} aria-expanded={showCredits}><span>API balance <strong>{creditBusy ? '…' : credits ? money(credits.available_balance_usd) : 'Unavailable'}</strong></span><span className="usage-summary">{credits?.usage ? `${money(credits.usage.total_cost_usd)} used this month` : 'Usage unavailable'}</span></button></div>
    </header>
    <main>
      {showCredits && <section className="credit-details" aria-label="API credit balance"><p><strong>Balance: {creditBusy ? 'Loading…' : credits ? money(credits.available_balance_usd) : 'Unavailable'}</strong></p>{credits && <><p>Purchased: {money(credits.purchased_balance_usd)}</p><p>Subscription: {money(credits.subscription_included_balance_usd)}</p><p>Used in {credits.usage?.month || 'this month'}: <strong>{credits.usage ? money(credits.usage.total_cost_usd) : 'Unavailable'}</strong></p>{credits.usage && <p>{credits.usage.total_requests} billable requests</p>}</>}<button className="button" onClick={refreshCredits} disabled={creditBusy}><RefreshCw size={14} className={creditBusy ? 'spin' : ''} />Refresh balance</button><p className="note">{creditError || `USD API balance from Pangram${credits ? `, checked at ${credits.checkedAt}` : ''}. Usage is for this API key in the current UTC month; balance is account-wide. Dashboard scan credits are separate.`}{credits?.usageError && ` Usage could not be loaded: ${credits.usageError}`}</p></section>}
      {view === 'checker' ? <>
        <div className="page-heading"><div><h1>{result?'Your analysis':'Check your draft'}</h1><p>{result?`${title} · ${words.toLocaleString()} words`:'Analyze text, review passages, copy the feedback.'}</p></div><button className="button" onClick={reset}><Plus size={17} />New document</button></div>
        {status?.connected === false && <div className="error" role="alert"><span>{status.error}</span></div>}
        {result&&<div className="results-tabs" aria-label="Result view"><button aria-pressed={resultView==='analysis'} onClick={()=>setResultView('analysis')}>Analysis overview</button><button aria-pressed={resultView==='document'} onClick={()=>setResultView('document')}>Document & feedback</button></div>}
        {result&&resultView==='analysis'&&<><AnalysisWorkspace key={activeId||result.traceAnalyzedAt} result={result} windows={windows} selected={selected} onSelect={setSelected} threshold={threshold} setThreshold={setThreshold} annotations={annotations} onReviewChange={updateReview} saveStatus={saveStatus} onOpenDocument={()=>{setResultView('document');setEdit(false);requestAnimationFrame(()=>{const passage=document.getElementById(`document-passage-${selected}`);passage?.focus({preventScroll:true});passage?.scrollIntoView({block:'center'});});}} onCopy={copyFeedback} onDownload={download}/>{historyError&&<p className="error" role="alert">{historyError}</p>}</>}
        <div className="result-document" hidden={!!result&&resultView!=='document'}>
        <div className="workspace">
          <div className="document-column"><section className="editor-panel" aria-label="Document editor">
            <div className="editor-toolbar"><div className="title-field"><FileText size={16} /><input aria-label="Document title" value={title} maxLength={100} onChange={e => setTitle(e.target.value)} /></div><div className="editor-actions">{result && <button onClick={() => setEdit(!edit)}>{edit ? 'Show passages' : 'Edit text'}</button>}<button aria-label="Import text file" onClick={() => upload.current.click()} disabled={busy || sourceBusy}><Upload size={16} />Import</button></div></div>
            <input type="file" ref={upload} accept=".txt,.md,text/plain,text/markdown" hidden onChange={importFile} />
            <div className={`document ${!text ? 'is-empty' : ''}`}>
              {result && !edit ? <div className="document-reading">{renderPassages()}</div> : <textarea aria-label="Text to analyze" placeholder="Paste or type your draft here…" value={text} disabled={busy || sourceBusy} onChange={e => { generation.current++; setText(e.target.value); setResult(null); setSourceResult(null); setSelected(null); setError(''); }} spellCheck={false} />}
              {!text && <div className="empty-editor"><p>Paste a draft above or import a text file to get started.</p><div><button className="button" onClick={() => { setText(SAMPLE); setTitle('The corner bakery'); }}>Try an example</button><button className="text-button" onClick={() => upload.current.click()}>Import .txt or .md</button></div><small>Any length.</small></div>}
            </div>
            <div className="editor-footer"><div className="document-count"><span>{words.toLocaleString()} words</span><span>{text.length.toLocaleString()} characters</span></div><button className="button primary" disabled={words < 1 || busy || sourceBusy} onClick={analyze}>{busy && <LoaderCircle size={16} className="spin" />}{busy ? 'Analyzing…' : result ? 'Analyze again' : 'Analyze text'}</button></div>
            {busy && <div className="loading-progress" role="status">{phase}<button onClick={cancel}>Stop waiting</button></div>}
          </section>
        {error && <div className="error" role="alert"><span>{error}</span><button aria-label="Dismiss error" onClick={() => setError('')}><X size={17} /></button></div>}
        <p className="privacy-note">Analyze and Check sources send text to Pangram. Completed analyses are saved in this browser. {busy && 'Stopping the wait does not cancel a submitted Pangram task or its charge.'}</p>
        {historyError && <p className="error" role="alert">{historyError}</p>}
        {result && <section className="feedback-section"><div className="section-title"><h2>Feedback to copy</h2><button className="button" onClick={copyFeedback}><Copy size={15} />Copy feedback</button></div><p>Paste this block into your writing assistant to revise the marked passages.</p><textarea className="feedback-block" ref={feedbackRef} aria-label="Copyable feedback" value={feedback} readOnly /></section>}
          </div>
          <aside className="review-sidebar" aria-label="Results and settings">
            <section className="analysis-section"><div className="section-title"><h2>Analysis</h2>{result && <button className="text-button" onClick={download} aria-label="Download report"><Download size={16} /></button>}</div>
              {!result ? <div className="result-empty"><p>{busy ? 'Pangram is processing your draft. Results will appear here.' : 'Run an analysis to see the document breakdown and labeled passages.'}</p><div className="category-key">{categories.map(([id, , label]) => <span key={id}><i className={`swatch ${id}`} />{label}</span>)}</div></div> : <>
                <h3 className="result-headline">{result.headline || result.prediction_short}</h3><p className="result-description">{result.prediction}</p>
                {categories.every(([,field])=>validFraction(result[field])!==null)&&Math.abs(categories.reduce((sum,[,field])=>sum+result[field],0)-1)<.015&&<div className="composition-bar" aria-label="Document classification breakdown">{categories.map(([id, field]) => <span key={id} className={'bar-' + id} style={{ width: pct(field) + '%' }} />)}</div>}
                <div className="breakdown">{categories.map(([id, field, label]) => <div key={id}><span><i className={`swatch ${id}`} />{label}</span><strong>{formatPercent(result[field])}</strong></div>)}</div>
                <p className="note">Share of classified text, not probability of authorship.</p><p className="review-count" role="status">{flagged.length} of {windows.length} passages marked for review</p>
                {!windows.length && <p className="note">Pangram returned no verifiable passage ranges. The document result is shown above.</p>}
                {windows.some(w => assistanceScore(w) === null) && <p className="note">Some passages have no assistance score and cannot be filtered by sensitivity.</p>}
                <p className="note">{result.traceModel} / version {result.version || 'unspecified'}</p>
              </>}
            </section>
            <section className="settings-section" aria-label="Review options"><div className="section-title"><h2>Review options</h2></div><label htmlFor="sensitivity">Which passages need feedback?</label><select id="sensitivity" aria-describedby="sensitivity-help" value={threshold} onChange={e => setThreshold(Number(e.target.value))}><option value="0.2">Include weaker signals</option><option value="0.5">Moderate signals and above</option><option value="0.8">Strong signals only</option></select><p className="note" id="sensitivity-help">Changes the Review badges and copied feedback. Pangram’s labels stay the same. No extra charge.</p><details className="model-field"><summary>Advanced: detection model</summary><label htmlFor="model">Model for the next analysis</label><select id="model" disabled={busy} value={model} onChange={e => setModel(e.target.value)}><option value="auto">Automatic</option>{[...new Set(models)].map(m => <option value={m} key={m}>{m === 'default' ? 'Pangram default' : m}</option>)}</select><p className="note">Each new analysis uses API credits.</p></details></section>
            {picked && <section className="detail-section"><div className="section-title"><h2>Passage {picked.index + 1}</h2><button aria-label="Close passage details" onClick={() => setSelected(null)}><X size={16} /></button></div><p className="passage-label">{picked.label} / {picked.confidence || 'Unspecified'} confidence</p><h3>Editing notes</h3><ol>{recommendations(picked.text, picked.label).map((n, i) => <li key={i}><strong>{n.title}</strong>{n.body}</li>)}</ol><details className="model-field"><summary>Detector details</summary><dl className="signal-data"><dt>AI-assistance score</dt><dd>{assistanceScore(picked)?.toFixed(2) ?? 'Not returned'}</dd>{typeof picked.is_humanized === 'boolean' && <><dt>Humanizer signal</dt><dd>{picked.is_humanized ? 'Detected' : 'Not detected'}</dd></>}{Array.isArray(picked.class_probabilities) && picked.class_probabilities.length === 3 && picked.class_probabilities.every(v => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 1) && ['Human', 'AI-assisted', 'AI-generated'].map((label, i) => <React.Fragment key={label}><dt>{label} model probability</dt><dd>{Math.round(picked.class_probabilities[i] * 100)}%</dd></React.Fragment>)}</dl><p className="note">Model signals can be wrong. A humanizer signal is Pangram’s estimate of automated rewriting.</p></details><p className="note">Editing notes describe visible writing patterns, not the reasons for Pangram’s classification.</p></section>}
            <section className="detail-section" aria-label="Source checking"><h2>Check sources</h2><p className="note">Find matches to online text. This is a separate, paid plagiarism check.</p><button className="button source-action" onClick={checkSources} disabled={busy || sourceBusy || words < 1}>{sourceBusy && <LoaderCircle size={15} className="spin" />}{sourceBusy ? 'Checking sources…' : 'Check sources (uses credits)'}</button>{sourceResult && <><p className="review-count">{sourceResult.plagiarism_detected ? 'Potential source matches found' : 'No source matches returned'}</p><p className="note">{typeof sourceResult.percent_plagiarized === 'number' && `${sourceResult.percent_plagiarized.toFixed(1)}% of text matched. `}Review matches in context; quoted material can also match.</p>{(sourceResult.plagiarized_content || []).map((match, i) => <div className="source-match" key={i}>{/^https?:\/\//i.test(match.source_url) ? <a href={match.source_url} target="_blank" rel="noreferrer">{match.source_url}</a> : <span>Source URL unavailable</span>}<p>{match.matched_text}</p></div>)}</>}</section>
          </aside>
        </div>
        </div>
      </> : view === 'history' ? <>
        <div className="page-heading"><div><h1>Saved history</h1><p>{history.length} analyses saved in this browser. No app-imposed limit.</p></div>{history.length > 0 && <button className="button" onClick={clearHistory}>Delete all history</button>}</div>
        {historyError && <p className="error" role="alert">{historyError}</p>}
        {history.length>0&&<div className="history-controls"><label>Search saved documents<input aria-label="Search saved documents" type="search" value={historyQuery} onChange={e=>setHistoryQuery(e.target.value)} placeholder="Find a document…"/></label><label>Sort history<select aria-label="Sort history" value={historySort} onChange={e=>setHistorySort(e.target.value)}><option value="newest">Newest first</option><option value="oldest">Oldest first</option><option value="title">Title A–Z</option><option value="words">Most words</option></select></label></div>}
        <div className="history-list">{!history.length ? <div className="history-empty"><h2>No analyses yet</h2><p>Completed documents will appear here.</p><button className="button" onClick={() => setView('checker')}>Open document</button></div> : visibleHistory.map(h => <div className="history-entry" key={h.id}><button className="history-row" onClick={() => { if (busy) cancel(); generation.current++; setActiveId(h.id);setAnnotations(h.result.traceReview||{});setSaveStatus('');setResultView('analysis');setSourceResult(null); setText(h.result.text); setTitle(h.title); setResult(h.result); setSelected(segments(h.result.text,h.result.windows)[0]?.index??null); setEdit(false); setView('checker'); setError(''); }}><FileText size={18} /><div><strong>{h.title}</strong><small>{new Date(h.result.traceAnalyzedAt).toLocaleString()} / {wordCount(h.result.text)} words</small></div><span>{h.result.prediction_short}</span><ChevronRight size={16} /></button><button className="delete-history" aria-label={`Delete saved analysis ${h.title}`} onClick={() => removeHistory(h.id)}><X size={16} /></button></div>)}{history.length>0&&!visibleHistory.length&&<div className="history-empty"><p>No documents match your search.</p><button className="button" onClick={()=>setHistoryQuery('')}>Clear search</button></div>}</div><p className="note">Saved only on this browser and address. Clearing site data removes history. Storage capacity depends on your browser.</p>
      </> : <>
        <div className="page-heading"><div><h1>How it works</h1><p>What the labels and settings mean.</p></div></div><article className="guide"><h2>Detection and passage labels</h2><p>Trace sends text to Pangram and shows its document summary, passage labels, and confidence when available. Each labeled box corresponds to a returned passage, which can contain several sentences. Unmatched text is shown without a label.</p><h2>Review sensitivity</h2><p>Pangram returns an assistance score from 0 to 1 for each scored passage. Lower thresholds mark more passages for review; higher thresholds mark fewer. This is a local review filter. It does not retrain the detector, change classifications, or make a new API call. Passages without scores keep their labels but cannot be thresholded.</p><h2>Editorial feedback</h2><p>Editing notes use simple rules to suggest clearer language, specific examples, and evidence. The copyable block includes passages meeting your threshold and their notes. It does not explain the detector’s reasoning or promise a lower score.</p><h2>Accuracy</h2><p>Detection can make mistakes. Review the writing, its sources, and draft history before drawing conclusions. Percentage breakdowns describe the share of text in each category, not the probability that a person used AI.</p><h2>Credits and privacy</h2><p>The credit counter shows your USD API balance and current-month API-key spend. It refreshes on load, manually, and after paid requests. It is separate from dashboard scan credits. Analyze and Check sources send text to Pangram. Your key stays on the server, public report links are disabled, and completed detection results are saved locally in this browser until you delete them. Pangram’s data policies apply.</p><a href="https://docs.pangram.com" target="_blank" rel="noreferrer">Pangram API documentation</a></article>
      </>}
      <footer className="page-footer"><span>Trace / local writing workspace</span><span>Detection by Pangram. Review results in context.</span></footer>
    </main>{toast && <div className="toast" role="status"><Check size={16} />{toast}</div>}
  </>;
}
createRoot(document.getElementById('root')).render(<App />);
