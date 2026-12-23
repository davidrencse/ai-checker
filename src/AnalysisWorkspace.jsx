import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Box, ChartNoAxesCombined, RotateCcw, ArrowUp, ArrowDown, ChevronDown, ChevronLeft, ChevronRight, Search, SlidersHorizontal, Download, Copy, ArrowRight, Check, Type, LoaderCircle } from 'lucide-react';
import { assistanceScore, documentScore, needsReview, passageNotes, crossCheckPlan, wordCount, organizePassages, analysisCoverage, formatPercent, validFraction } from './analysis';
import './analysis-workspace.css';
import './readability.css';

const categories=[['ai','fraction_ai','AI-generated'],['assisted','fraction_ai_assisted','AI-assisted'],['human','fraction_human','Human-written']];
const statuses=[['unreviewed','To review'],['revising','Revising'],['done','Reviewed']];
const scoreLabel=w=>assistanceScore(w)?.toFixed(2) ?? 'Not returned';
const plural=(n,word)=>`${n} ${word}${n===1?'':'s'}`;
// A passage whose readings disagree has no safe label, so every list, badge and swatch says so the same way.
export const isInconclusive=w=>w.crossCheck?.stable===false;
export const passageLabel=w=>isInconclusive(w)?'Inconclusive':w.label||'Unclassified';
export const passageMark=w=>isInconclusive(w)?'mixed':w.kind;
const pointDescription=w=>`Passage ${w.index+1}: ${w.label||'Unclassified'}, score ${scoreLabel(w)}, ${wordCount(w.text)} words${w.crossCheck?w.crossCheck.stable?', readings agree':', inconclusive':''}`;

function PassageMap({windows,selected,onSelect,threshold,documentLength}) {
  const [mode,setMode]=useState('2d'),[angle,setAngle]=useState(-.55),[tilt,setTilt]=useState(.48);
  const drag=useRef(null);
  const scored=windows.filter(w=>assistanceScore(w)!==null);
  const maxWords=Math.max(1,...scored.map(w=>wordCount(w.text)));
  const project=([x,y,z])=>{
    const a=(x-.5)*380,b=y*140,c=(z-.5)*190;
    const rx=a*Math.cos(angle)+c*Math.sin(angle),rz=-a*Math.sin(angle)+c*Math.cos(angle);
    return [350+rx,240-b*Math.cos(tilt)+rz*Math.sin(tilt),rz];
  };
  const xy=point=>project(point).slice(0,2).join(',');
  const location=w=>documentLength ? w.start/documentLength : 0;
  const points=scored.map(w=>({w,p:mode==='3d'?project([location(w),assistanceScore(w),wordCount(w.text)/maxWords]):[64+location(w)*576,282-assistanceScore(w)*218,0]})).sort((a,b)=>a.p[2]-b.p[2]);
  const active=windows.find(w=>w.index===selected);
  const choose=(e,w)=>{if(e.type==='keydown' && !['Enter',' '].includes(e.key))return;e.preventDefault();onSelect(w.index);};
  return <section className="passage-map" aria-labelledby="map-heading">
    <div className="map-heading"><div><h2 id="map-heading">The shape of your draft</h2><p>{mode==='2d'?'Assistance scores across the document.':'Position, assistance score, and passage length in space.'}</p></div><div className="view-switch" aria-label="Chart view"><button aria-pressed={mode==='2d'} onClick={()=>setMode('2d')}><ChartNoAxesCombined size={16}/>2D</button><button aria-pressed={mode==='3d'} onClick={()=>setMode('3d')}><Box size={16}/>3D</button></div></div>
    {!scored.length ? <div className="chart-empty"><ChartNoAxesCombined size={32}/><h3>No scored passages to plot</h3><p>Unscored passages remain available in the table. Missing scores are never plotted as zero.</p></div> : <>
      <svg className={`analysis-chart ${mode}`} viewBox="0 0 700 350" role="group" aria-label={`${mode==='3d'?'3D':'2D'} passage map. Select a point or use the passage table.`}
        onPointerDown={e=>{if(mode!=='3d'||e.target.closest('[role=button]'))return;drag.current={x:e.clientX,y:e.clientY,angle,tilt};e.currentTarget.setPointerCapture(e.pointerId);}}
        onPointerMove={e=>{if(!drag.current)return;setAngle(drag.current.angle+(e.clientX-drag.current.x)*.008);setTilt(Math.max(.15,Math.min(.9,drag.current.tilt+(e.clientY-drag.current.y)*.004)));}}
        onPointerUp={()=>{drag.current=null;}} onPointerCancel={()=>{drag.current=null;}}>
        <title>Passage assistance map</title>
        {mode==='2d'?<g className="chart-grid">
          {[0,.25,.5,.75,1].map(v=><g key={v}><line x1="64" x2="640" y1={282-v*218} y2={282-v*218}/><text x="48" y={286-v*218} textAnchor="end">{v.toFixed(2)}</text></g>)}
          {[0,.25,.5,.75,1].map(v=><g key={v}><line x1={64+v*576} x2={64+v*576} y1="64" y2="282"/><text x={64+v*576} y="307" textAnchor="middle">{Math.round(v*100)}%</text></g>)}
          <text x="64" y="30">AI-assistance score</text><text x="352" y="338" textAnchor="middle">Position in document</text>
          <line className="threshold-line" x1="64" x2="640" y1={282-threshold*218} y2={282-threshold*218}/><text className="threshold-label" x="636" y={274-threshold*218} textAnchor="end">Review ≥ {threshold.toFixed(2)}</text>
        </g>:<g className="chart-grid">
          <polygon className="chart-floor" points={[[0,0,0],[1,0,0],[1,0,1],[0,0,1]].map(xy).join(' ')}/>
          {[0,.25,.5,.75,1].map(v=><g key={v}><polyline points={[[v,0,0],[v,0,1]].map(xy).join(' ')}/><polyline points={[[0,0,v],[1,0,v]].map(xy).join(' ')}/><polyline points={[[0,v,0],[1,v,0]].map(xy).join(' ')}/><text x={project([0,v,0])[0]-12} y={project([0,v,0])[1]+4} textAnchor="end">{v.toFixed(2)}</text></g>)}
          <polyline className="chart-axis" points={[[0,1,0],[0,0,0],[1,0,0]].map(xy).join(' ')}/>
          <text x={project([.5,0,0])[0]} y={project([.5,0,0])[1]+24} textAnchor="middle">Position 0–100%</text>
          <text x={project([1,0,1])[0]} y={project([1,0,1])[1]+24} textAnchor="middle">0–{maxWords} words</text>
          <polygon className="threshold-plane" points={[[0,threshold,0],[1,threshold,0],[1,threshold,1],[0,threshold,1]].map(xy).join(' ')}/>
        </g>}
        {points.map(({w,p})=><g key={w.index}>
          {mode==='3d'&&<line className="point-stem" x1={p[0]} y1={p[1]} x2={project([location(w),0,wordCount(w.text)/maxWords])[0]} y2={project([location(w),0,wordCount(w.text)/maxWords])[1]}/>}
          {mode==='2d'&&w.crossCheck?.spread>0&&(()=>{const values=w.crossCheck.readings.map(r=>r.score).filter(v=>v!==null);return <line className="point-range" x1={p[0]} x2={p[0]} y1={282-Math.max(...values)*218} y2={282-Math.min(...values)*218}/>;})()}
          <g role="button" tabIndex="0" aria-label={pointDescription(w)} aria-pressed={selected===w.index} className={`chart-point ${w.kind} ${isInconclusive(w)?'mixed':''} ${selected===w.index?'selected':''}`} transform={`translate(${p[0]} ${p[1]})`} onClick={e=>choose(e,w)} onKeyDown={e=>choose(e,w)}>
            <title>{pointDescription(w)}</title><circle className="point-target" r="22"/>
            {w.kind==='ai'?<rect className="point-shape" x="-8" y="-8" width="16" height="16" rx="2"/>:w.kind==='assisted'?<path className="point-shape" d="M0 -10 L10 0 L0 10 L-10 0 Z"/>:<circle className="point-shape" r="8"/>}
            <text y="-17" textAnchor="middle">P{w.index+1}</text>
          </g>
        </g>)}
      </svg>
      {mode==='3d'&&<div className="orbit-controls"><span>Drag to orbit</span><label>Rotation<input aria-label="3D rotation" type="range" min="-3.14" max="3.14" step=".01" value={angle} onChange={e=>setAngle(+e.target.value)}/></label><label>Tilt<input aria-label="3D tilt" type="range" min=".15" max=".9" step=".01" value={tilt} onChange={e=>setTilt(+e.target.value)}/></label><button aria-label="Reset 3D view" onClick={()=>{setAngle(-.55);setTilt(.48);}}><RotateCcw size={16}/></button></div>}
    </>}
    <div className="map-legend"><span><i className="legend-symbol ai"/>AI-generated</span><span><i className="legend-symbol assisted"/>AI-assisted</span><span><i className="legend-symbol human"/>Human-written</span>{windows.some(isInconclusive)&&<span><i className="swatch mixed"/>Inconclusive</span>}{windows.some(w=>w.kind==='unknown')&&<span><i className="legend-symbol unknown"/>Unclassified</span>}</div>
    <div className="map-caption" aria-live="polite">{mode==='2d'&&windows.some(w=>w.crossCheck?.spread>0)&&<span className="map-axis-note">Vertical lines show the range across readings.</span>}{mode==='3d'&&<span className="map-axis-note">Height = assistance score. Dashed plane = review threshold {threshold.toFixed(2)}.</span>}{active?`Passage ${active.index+1} selected · score ${scoreLabel(active)} · ${wordCount(active.text)} words`:'Select a point to inspect its passage and editing suggestions.'}{scored.length<windows.length&&` ${windows.length-scored.length} unscored passages omitted.`}</div>
  </section>;
}

export function Elapsed({since}) {
  const [now,setNow]=useState(Date.now());
  useEffect(()=>{const timer=setInterval(()=>setNow(Date.now()),1000);return()=>clearInterval(timer);},[]);
  const seconds=Math.max(0,Math.round((now-since)/1000));
  return <span className="elapsed" aria-hidden="true">{Math.floor(seconds/60)}:{String(seconds%60).padStart(2,'0')}</span>;
}
function DeeperStep({title,job,children,action,onStop}) {
  return <div className="deeper-step"><div><h3>{job?.running&&<LoaderCircle size={15} className="spin"/>}{title}{job?.running&&<Elapsed since={job.startedAt}/>}</h3><p role="status">{children}</p>{job?.error&&<p className="step-error" role="alert">{job.error}</p>}</div>{job?.running?<button className="button" onClick={onStop}>Stop waiting</button>:action}</div>;
}
function DeeperReview({result,windows,checkJob,notesJob,onCheck,onNotes,onStop,onShowMixed}) {
  const check=result.traceCrossCheck,notes=result.traceNotes;
  const plan=useMemo(()=>crossCheckPlan(result.text,windows),[result.text,windows]);
  const checked=windows.filter(w=>w.crossCheck),mixed=checked.filter(isInconclusive).length;
  const skipped=check?[check.tooShort?.length&&`${plural(check.tooShort.length,'passage')} too short to re-read.`,check.overLimit?.length&&`${plural(check.overLimit.length,'passage')} left out because the draft is over the job limit.`,check.failed?.length&&`${plural(check.failed.length,'passage')} could not be re-read.`].filter(Boolean).join(' '):'';
  const nothing=!windows.length?'There are no labeled passages to read again.':plan.overLimit.length?'This draft is over the limit for reading passages separately.':windows.length===1&&plan.tooShort.length?'The whole draft is one passage, so there is nothing to compare it with.':plan.tooShort.length?'The uncertain passages are too short to read separately.':'Every passage clearly reads as human, so nothing needs a second reading.';
  const noteCount=notes?windows.reduce((n,w)=>n+(w.notes?.length||0),0):0;
  return <section className="deeper-review" aria-label="Deeper review">
    <DeeperStep title="Double-check" job={checkJob} onStop={()=>onStop('check')} action={mixed?<button className="button" onClick={onShowMixed}>Show inconclusive</button>:(!check||checkJob?.error)&&plan.items.length?<button className="button" onClick={onCheck}>Double-check (uses credits)</button>:null}>
      {checkJob?.running?`Re-reading ${plural(checkJob.passages||plan.checked.length,'passage')} without the surrounding text${checkJob.completed?`, ${checkJob.completed} of ${checkJob.total} done`:''}. Scores update when this finishes. Stopping does not cancel the charge.`
        :checked.length?<>{mixed?`${mixed} of ${plural(checked.length,'re-read passage')} gave mixed readings, so treat ${mixed===1?'it':'them'} as inconclusive.`:`${checked.length===1?'The re-read passage':`All ${checked.length} re-read passages`} gave the same result each time.`} {skipped}</>
        :plan.items.length?`Read ${plural(plan.checked.length,'passage')} again without the surrounding text to see if the result holds. Bills about ${plan.units*100} words.`:nothing}
    </DeeperStep>
    <DeeperStep title="Edit notes from Claude" job={notesJob} onStop={()=>onStop('notes')} action={windows.length?<button className="button" onClick={onNotes}>{notes?'Review again':'Get edit notes'}</button>:null}>
      {notesJob?.running?'Claude is reading the whole draft. This can take a few minutes.'
        :notes?<>{notes.summary} <span className="step-meta">{plural(noteCount,'note')}{notes.dropped?`. ${plural(notes.dropped,'note')} removed for misquoting the draft`:''}.</span></>
        :'Suggestions that consider the whole draft. Sends it to Anthropic and uses your Anthropic account.'}
    </DeeperStep>
  </section>;
}
function Readings({passage}) {
  const check=passage.crossCheck;
  if(!check)return null;
  const scored=check.readings.filter(r=>r.score!==null),low=Math.min(...scored.map(r=>r.score)),high=Math.max(...scored.map(r=>r.score));
  return <details key={passage.index} className={`readings ${check.stable?'':'mixed'}`} open={!check.stable}>
    <summary><strong>{check.stable?'Readings agree':'Mixed readings'}</strong><span>{check.stable?'Pangram gave the same label each time.':'The result changed with the surrounding text.'}</span><ChevronDown size={16}/></summary>
    {check.strongerHalf&&<p>The signal is stronger in the {check.strongerHalf} half.</p>}
    {scored.length>1&&<div className="reading-track" aria-hidden="true"><i className="reading-range" style={{left:low*100+'%',width:(high-low)*100+'%'}}/>{scored.map(r=><i key={r.id} className="reading-tick" title={`${r.name}: ${r.score.toFixed(2)}`} style={{left:r.score*100+'%'}}/>)}</div>}
    <dl>{check.readings.map(r=><React.Fragment key={r.id}><dt>{r.name}</dt><dd>{r.halves?.every(v=>typeof v==='number')&&<span>{r.halves.map(v=>v.toFixed(2)).join(' and ')}</span>}{r.score===null?'Not returned':r.score.toFixed(2)}</dd></React.Fragment>)}{scored.length>1&&<><dt>Median, used for review</dt><dd><strong>{scoreLabel(passage)}</strong></dd></>}</dl>
  </details>;
}

function ReviewDetail({textToggle,passage,annotation,onChange,onOpenDocument,onBack,onPrevious,onNext,onComplete,hasPrevious,hasNext,saveStatus}) {
  if(!passage)return <aside className="review-detail"><h2>No passage selected</h2><p>Select a passage in the list to read it with editing suggestions and your notes.</p></aside>;
  const notes=passageNotes(passage),score=assistanceScore(passage),unsure=isInconclusive(passage);
  return <aside className="review-detail" aria-label="Selected passage">
    <button className="text-button back-to-list" onClick={onBack}><ChevronLeft size={16}/>Back to passages</button>
    <div className="section-title"><h2>Passage {passage.index+1}</h2><div className="passage-navigation">{textToggle}<button className="button" aria-label="Previous passage" disabled={!hasPrevious} onClick={onPrevious}><ChevronLeft size={16}/></button><button className="button" aria-label="Next passage" disabled={!hasNext} onClick={onNext}><ChevronRight size={16}/></button></div></div>
    <div className="detail-classification"><strong><i className={`swatch ${passageMark(passage)}`}/>{passageLabel(passage)}</strong>
      {unsure&&<p>First read as {passage.label||'unclassified'}, but other readings disagreed.</p>}
      <p>{[score===null?'No AI-assistance score':`AI-assistance score ${score.toFixed(2)} out of 1`,!unsure&&`${passage.confidence||'Unspecified'} confidence`,`${wordCount(passage.text)} words`].filter(Boolean).join(' · ')}</p></div>
    <Readings passage={passage}/>
    <blockquote>{passage.text}</blockquote>
    <button className="text-button passage-context" onClick={onOpenDocument}>Read in document <ArrowRight size={14}/></button>
    <h3>Editing suggestions</h3><p className="detail-explainer">{passage.notes?'From Claude, after reading the full draft. Independent of the detector score.':'Basic wording checks, independent of the detector score.'}</p>
    <ol className="suggestion-list">{notes.map(n=><li key={n.id}><div className="suggestion-heading"><strong>{n.title}</strong><span>{n.priority}</span></div>{n.evidence&&<q>{n.evidence}</q>}<p>{n.body}</p></li>)}</ol>
    <div className="review-fields"><label>Review status<select aria-label="Passage review status" value={annotation?.status||'unreviewed'} onChange={e=>onChange(passage.index,{status:e.target.value})}>{statuses.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><label>Your notes<textarea aria-label="Passage notes" value={annotation?.note||''} maxLength={5000} placeholder="Add context, sources, or your next edit…" onChange={e=>onChange(passage.index,{note:e.target.value})}/></label><p role="status">{saveStatus||'Your notes and status save automatically.'}</p></div>
    <div className="review-completion"><button className="button" onClick={onComplete} disabled={annotation?.status==='done'}><Check size={17}/>{annotation?.status==='done'?'Reviewed':'Mark reviewed & continue'}</button></div>
  </aside>;
}

export default function AnalysisWorkspace({result,windows,selected,onSelect,threshold,setThreshold,annotations,onReviewChange,saveStatus,onOpenDocument,onCopy,onDownload,checkJob,notesJob,onCheck,onNotes,onStop}) {
  const detailRef=useRef(null),listRef=useRef(null),rowsRef=useRef(null);
  const [mapOpen,setMapOpen]=useState(false),[toolsOpen,setToolsOpen]=useState(false),[largeText,setLargeText]=useState(()=>{try{return localStorage.getItem('trace-large-text')==='true';}catch{return false;}});
  // Side by side, a passage picked from the list usually opens in view already; only move the page when it does not.
  function moveFocus(ref,always=innerWidth<=900){requestAnimationFrame(()=>{const target=ref.current;if(!target)return;target.focus({preventScroll:true});const {top}=target.getBoundingClientRect();if(always||top<0||top>innerHeight*.65)target.scrollIntoView({block:'start',behavior:'instant'});});}
  function selectPassage(index,always){onSelect(index);moveFocus(detailRef,always);}
  function toggleText(){setLargeText(!largeText);try{localStorage.setItem('trace-large-text',String(!largeText));}catch{}}
  const [query,setQuery]=useState(''),[category,setCategory]=useState('all'),[review,setReview]=useState('all'),[sort,setSort]=useState('position'),[direction,setDirection]=useState('asc'),[page,setPage]=useState(0);
  const rows=useMemo(()=>organizePassages(windows,{query,category,review,sort,direction,threshold,annotations}),[windows,query,category,review,sort,direction,threshold,annotations]);
  const pageCount=Math.max(1,Math.ceil(rows.length/20)),currentPage=Math.min(page,pageCount-1),visible=rows.slice(currentPage*20,(currentPage+1)*20);
  const picked=windows.find(w=>w.index===selected);
  const selectedPosition=rows.findIndex(w=>w.index===selected);
  const filtered=query.trim()||category!=='all'||review!=='all';
  // Keep the open passage visible in the list, which scrolls on its own beside the reading panel.
  useEffect(()=>{const list=rowsRef.current,row=list?.querySelector('[aria-pressed=true]');if(!row)return;if(row.offsetTop<list.scrollTop)list.scrollTop=row.offsetTop;else if(row.offsetTop+row.offsetHeight>list.scrollTop+list.clientHeight)list.scrollTop=row.offsetTop+row.offsetHeight-list.clientHeight;},[selected,currentPage]);
  function startReview(){const queue=organizePassages(windows,{review:'flagged',threshold,sort:'score',direction:'desc'});setQuery('');setCategory('all');setReview('flagged');setSort('score');setDirection('desc');setPage(0);if(queue.length)selectPassage((queue.find(w=>annotations[w.index]?.status!=='done')||queue[0]).index,true);}
  function showMixed(){setQuery('');setCategory('all');setReview('mixed');setPage(0);const first=windows.find(isInconclusive);if(first)onSelect(first.index);moveFocus(listRef,true);}
  function openPosition(position){setPage(Math.floor(position/20));selectPassage(rows[position].index);}
  function completeReview(){if(!picked)return;onReviewChange(picked.index,{status:'done'});const remaining=rows.filter(w=>w.index!==picked.index&&annotations[w.index]?.status!=='done');const next=remaining.find(w=>rows.indexOf(w)>selectedPosition)||remaining[0];if(next)openPosition(rows.indexOf(next));}
  const coverage=analysisCoverage(result.text,windows),flagged=windows.filter(w=>needsReview(w,threshold)).length;
  const reviewed=windows.filter(w=>annotations[w.index]?.status==='done').length;
  const missing=Array.isArray(result.windows)?result.windows.length-windows.length:0;
  const complete=categories.every(([,field])=>validFraction(result[field])!==null)&&Math.abs(categories.reduce((n,[,field])=>n+result[field],0)-1)<.015;
  const resetFilters=()=>{setQuery('');setCategory('all');setReview('all');setPage(0);};
  const rowTag=w=>({done:'Reviewed',revising:'Revising'})[annotations[w.index]?.status]||(needsReview(w,threshold)?'Flagged':'');
  function exportRows(){
    const cell=value=>{const s=String(value??'');return '"'+(/^[=+@\-\t\r]/.test(s)?"'"+s:s).replaceAll('"','""')+'"';};
    const records=[['Passage','Classification','Assistance score','Document score','Double-check','Confidence','Words','Review status','Notes','Text'],...rows.map(w=>[w.index+1,w.label,assistanceScore(w),documentScore(w),w.crossCheck?w.crossCheck.stable?'Readings agree':'Mixed readings':'Not re-read',w.confidence,wordCount(w.text),annotations[w.index]?.status||'unreviewed',annotations[w.index]?.note||'',w.text])];
    const url=URL.createObjectURL(new Blob(['\uFEFF'+records.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='trace-passages.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <div className={`analysis-workspace ${largeText?'large-reading':''}`}>
    <div className="analysis-overview"><div className="analysis-verdict"><h2>{result.headline||result.prediction_short||'Analysis complete'}</h2><p>{result.prediction||'Review individual passage labels and scores below.'}</p>
        <div className="report-actions">{flagged?<><button className="button primary start-review-action" onClick={startReview}>Review flagged passages ({flagged})<ArrowRight size={17}/></button><button className="button" onClick={onCopy}><Copy size={15}/>Copy edit prompt</button></>:<p className="nothing-flagged">{windows.length&&windows.every(w=>assistanceScore(w)===null)?'No scores were returned, so no passage could be flagged.':<><Check size={17}/>No passages are flagged for review.</>}</p>}</div></div>
      <div className="analysis-composition">{complete&&<div className="composition-bar" role="img" aria-label="Document classification breakdown">{categories.filter(([,field])=>result[field]>0).map(([id,field])=><span key={id} className={'bar-'+id} style={{width:result[field]*100+'%'}}/>)}</div>}<div className="composition-values">{categories.map(([id,field,label])=><div key={id} className={validFraction(result[field])?'':'none'}><span><i className={`swatch ${id}`}/>{label}</span><strong>{formatPercent(result[field])}</strong></div>)}</div><p className="note">Share of the text with each label, not the chance that AI wrote it.{!complete&&' A complete, consistent breakdown was not returned.'}</p></div>
    </div>
    {(missing>0||coverage!==null&&coverage<.99)&&<p className="mapping-notice" role="status">{missing>0?`${missing} returned passage(s) could not be safely mapped. `:''}{coverage!==null&&`${formatPercent(coverage)} of the text has a passage label. `}Read the full document before interpreting these results.</p>}
    <DeeperReview result={result} windows={windows} checkJob={checkJob} notesJob={notesJob} onCheck={onCheck} onNotes={onNotes} onStop={onStop} onShowMixed={showMixed}/>
    <div className="analysis-body"><div className="analysis-explorer">
      <section ref={listRef} tabIndex="-1" className="passage-organizer" aria-labelledby="organizer-heading">
        <div className="section-title"><h2 id="organizer-heading">Passages</h2>{windows.length>0&&<span>{reviewed} of {windows.length} reviewed</span>}<button className="button" aria-expanded={toolsOpen} aria-controls="passage-tools" onClick={()=>setToolsOpen(!toolsOpen)}><SlidersHorizontal size={15}/>Find and filter</button></div>
        <div id="passage-tools" className="explorer-controls" hidden={!toolsOpen}><label className="passage-search"><span>Search passages or notes</span><div><Search size={16}/><input aria-label="Search passages or notes" type="search" placeholder="Find a phrase or note…" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/></div></label><label>Classification<select aria-label="Filter classification" value={category} onChange={e=>{setCategory(e.target.value);setPage(0);}}><option value="all">All classifications</option>{categories.map(([id,,label])=><option key={id} value={id}>{label}</option>)}<option value="unknown">Unclassified</option></select></label><label>Review<select aria-label="Filter review status" value={review} onChange={e=>{setReview(e.target.value);setPage(0);}}><option value="all">All passages</option><option value="flagged">Flagged</option>{windows.some(w=>w.crossCheck)&&<option value="mixed">Inconclusive</option>}{statuses.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><div className="sort-field"><label>Sort by<select aria-label="Sort passages" value={sort} onChange={e=>{setSort(e.target.value);setDirection(e.target.value==='score'?'desc':'asc');setPage(0);}}><option value="position">Document order</option><option value="score">AI-assistance score</option><option value="words">Word count</option><option value="label">Classification</option><option value="status">Review status</option></select></label><button className="button sort-direction" aria-label={direction==='asc'?'Sort descending':'Sort ascending'} onClick={()=>setDirection(direction==='asc'?'desc':'asc')}>{direction==='asc'?<ArrowUp size={16}/>:<ArrowDown size={16}/>}</button></div><label>Flag for review<select aria-label="Analysis review threshold" value={threshold} onChange={e=>setThreshold(+e.target.value)}><option value="0.2">More passages (score 0.20+)</option><option value="0.5">Moderate signals (score 0.50+)</option><option value="0.8">Strong signals (score 0.80+)</option></select></label><p>Flagging changes the review list and the edit prompt. It does not start a new check.</p></div>
        {filtered&&<p className="filter-summary" role="status">Showing {rows.length} of {plural(windows.length,'passage')}.<button className="text-button" onClick={resetFilters}>Clear filters</button></p>}
        {rows.length?<ol key={currentPage} ref={rowsRef} className="passage-list">{visible.map(w=><li key={w.index}><button className="passage-row" aria-label={`Read passage ${w.index+1}: ${passageLabel(w)}, score ${scoreLabel(w)}${rowTag(w)&&`, ${rowTag(w).toLowerCase()}`}`} aria-pressed={selected===w.index} onClick={()=>selectPassage(w.index)}>
            <span className="row-head"><b>{w.index+1}</b><i className={`swatch ${passageMark(w)}`}/><strong>{passageLabel(w)}</strong>{rowTag(w)&&<em>{rowTag(w)}</em>}<span className="row-score">{assistanceScore(w)===null?'No score':`Score ${scoreLabel(w)}`}</span></span>
            <span className="row-text">{w.text}</span>
          </button></li>)}</ol>:<p className="explorer-empty">{windows.length?'No passages match these filters.':'No verifiable passages were returned.'}</p>}
        {pageCount>1&&<div className="explorer-footer"><button disabled={!currentPage} onClick={()=>setPage(currentPage-1)}>Previous</button><span>Page {currentPage+1} of {pageCount}</span><button disabled={currentPage===pageCount-1} onClick={()=>setPage(currentPage+1)}>Next</button></div>}
        <div className="list-exports"><button className="text-button" onClick={onDownload}><Download size={14}/>Download report</button><button className="text-button" onClick={exportRows} disabled={!rows.length}><Download size={14}/>Export CSV</button></div>
      </section>
    </div><div ref={detailRef} tabIndex="-1" aria-label="Passage reading panel" className="review-detail-anchor">{picked&&selectedPosition<0&&<p className="filtered-selection">This passage is outside your current filters. <button className="text-button" onClick={resetFilters}>Show all passages</button></p>}<ReviewDetail textToggle={<button className="button text-toggle" aria-label="Larger text" title="Larger text" aria-pressed={largeText} onClick={toggleText}><Type size={17}/></button>} passage={picked} annotation={annotations[selected]} onChange={onReviewChange} onOpenDocument={onOpenDocument} onBack={()=>moveFocus(listRef,true)} onPrevious={()=>openPosition(selectedPosition-1)} onNext={()=>openPosition(selectedPosition+1)} hasPrevious={selectedPosition>0} hasNext={selectedPosition>=0&&selectedPosition<rows.length-1} onComplete={completeReview} saveStatus={saveStatus}/></div></div>
    <div className="map-disclosure"><button className="map-toggle" aria-expanded={mapOpen} aria-controls="passage-map-content" onClick={()=>setMapOpen(!mapOpen)}><ChartNoAxesCombined size={20}/><span>{mapOpen?'Hide passage map':'Show passage map'}<small>See where the scores rise and fall across the draft</small></span><ChevronDown className={mapOpen?'expanded':''} size={18}/></button><div id="passage-map-content" hidden={!mapOpen}><PassageMap windows={rows} selected={selected} onSelect={selectPassage} threshold={threshold} documentLength={result.text.length}/></div></div>
    <p className="analysis-caveat">Detection is an estimate, not proof. Scores run from 0 to 1, and a higher score means more signs of AI assistance. Readings that agree show the result is repeatable, not that it is right. Look at sources and earlier drafts before drawing conclusions. Checked with {result.traceModel||'an unspecified model'}, version {result.version||'unknown'}.</p>
  </div>;
}
