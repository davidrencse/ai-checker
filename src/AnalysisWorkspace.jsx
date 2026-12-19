import React, { useMemo, useRef, useState } from 'react';
import { Box, ChartNoAxesCombined, RotateCcw, ArrowUpDown, ArrowUp, ArrowDown, ChevronDown, ChevronLeft, ChevronRight, Search, Download, Copy, ArrowRight, Check, Type } from 'lucide-react';
import { assistanceScore, needsReview, recommendations, wordCount, organizePassages, analysisCoverage, formatPercent, validFraction } from './analysis';
import './analysis-workspace.css';
import './readability.css';

const categories=[['ai','fraction_ai','AI-generated'],['assisted','fraction_ai_assisted','AI-assisted'],['human','fraction_human','Human-written']];
const statuses=[['unreviewed','To review'],['revising','Revising'],['done','Reviewed']];
const scoreLabel=w=>assistanceScore(w)?.toFixed(2) ?? 'Not returned';
const pointDescription=w=>`Passage ${w.index+1}: ${w.label||'Unclassified'}, score ${scoreLabel(w)}, ${wordCount(w.text)} words`;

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
          <g role="button" tabIndex="0" aria-label={pointDescription(w)} aria-pressed={selected===w.index} className={`chart-point ${w.kind} ${selected===w.index?'selected':''}`} transform={`translate(${p[0]} ${p[1]})`} onClick={e=>choose(e,w)} onKeyDown={e=>choose(e,w)}>
            <title>{pointDescription(w)}</title><circle className="point-target" r="22"/>
            {w.kind==='ai'?<rect className="point-shape" x="-8" y="-8" width="16" height="16" rx="2"/>:w.kind==='assisted'?<path className="point-shape" d="M0 -10 L10 0 L0 10 L-10 0 Z"/>:<circle className="point-shape" r="8"/>}
            <text y="-17" textAnchor="middle">P{w.index+1}</text>
          </g>
        </g>)}
      </svg>
      {mode==='3d'&&<div className="orbit-controls"><span>Drag to orbit</span><label>Rotation<input aria-label="3D rotation" type="range" min="-3.14" max="3.14" step=".01" value={angle} onChange={e=>setAngle(+e.target.value)}/></label><label>Tilt<input aria-label="3D tilt" type="range" min=".15" max=".9" step=".01" value={tilt} onChange={e=>setTilt(+e.target.value)}/></label><button aria-label="Reset 3D view" onClick={()=>{setAngle(-.55);setTilt(.48);}}><RotateCcw size={16}/></button></div>}
    </>}
    <div className="map-legend"><span><i className="legend-symbol ai"/>AI-generated</span><span><i className="legend-symbol assisted"/>AI-assisted</span><span><i className="legend-symbol human"/>Human-written</span>{windows.some(w=>w.kind==='unknown')&&<span><i className="legend-symbol unknown"/>Unclassified</span>}</div>
    <div className="map-caption" aria-live="polite">{mode==='3d'&&<span className="map-axis-note">Height = assistance score. Dashed plane = review threshold {threshold.toFixed(2)}.</span>}{active?`Passage ${active.index+1} selected · score ${scoreLabel(active)} · ${wordCount(active.text)} words`:'Select a point to inspect its passage and editing suggestions.'}{scored.length<windows.length&&` ${windows.length-scored.length} unscored passages omitted.`}</div>
  </section>;
}

function ReviewDetail({passage,annotation,onChange,onOpenDocument,onBack,onPrevious,onNext,onComplete,hasPrevious,hasNext,saveStatus}) {
  if(!passage)return <aside className="review-detail"><h2>Inspect a passage</h2><p>Select a point or a row to see the exact text, editing suggestions, and your review notes.</p></aside>;
  const notes=recommendations(passage.text,passage.label);
  return <aside className="review-detail" aria-label="Selected passage">
    <div className="passage-navigation"><button className="text-button" onClick={onBack}><ChevronLeft size={16}/>Back to passages</button><div><button className="button" aria-label="Previous passage" disabled={!hasPrevious} onClick={onPrevious}><ChevronLeft size={16}/></button><button className="button" aria-label="Next passage" disabled={!hasNext} onClick={onNext}><ChevronRight size={16}/></button></div></div>
    <div className="section-title"><h2>Passage {passage.index+1}</h2><span>{wordCount(passage.text)} words</span></div>
    <p className="detail-classification">{passage.label||'Unclassified'}<br/><span>AI-assistance score: {assistanceScore(passage)===null?'Not returned':`${scoreLabel(passage)} / 1`}<br/>{passage.confidence||'Unspecified'} classification confidence</span></p>
    <blockquote>{passage.text}</blockquote>
    <button className="text-button passage-context" onClick={onOpenDocument}>Read in document <ArrowRight size={14}/></button>
    <h3>Editing suggestions</h3><p className="detail-explainer">Based on the wording below, independently of the detector score.</p>
    <ol className="suggestion-list">{notes.map(n=><li key={n.id}><div className="suggestion-heading"><strong>{n.title}</strong><span>{n.priority}</span></div>{n.evidence&&<q>{n.evidence}</q>}<p>{n.body}</p></li>)}</ol>
    <div className="review-fields"><label>Review status<select aria-label="Passage review status" value={annotation?.status||'unreviewed'} onChange={e=>onChange(passage.index,{status:e.target.value})}>{statuses.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label><label>Your notes<textarea aria-label="Passage notes" value={annotation?.note||''} maxLength={5000} placeholder="Add context, sources, or your next edit…" onChange={e=>onChange(passage.index,{note:e.target.value})}/></label></div>
    <div className="review-completion"><button className="button primary" onClick={onComplete} disabled={annotation?.status==='done'}><Check size={17}/>{annotation?.status==='done'?'Reviewed':'Mark reviewed & continue'}</button><p role="status">{saveStatus||'Your notes and status save automatically.'}</p></div>
  </aside>;
}

export default function AnalysisWorkspace({result,windows,selected,onSelect,threshold,setThreshold,annotations,onReviewChange,saveStatus,onOpenDocument,onCopy,onDownload}) {
  const detailRef=useRef(null),listRef=useRef(null);
  const [mapOpen,setMapOpen]=useState(false),[largeText,setLargeText]=useState(()=>{try{return localStorage.getItem('trace-large-text')==='true';}catch{return false;}});
  function moveFocus(ref){requestAnimationFrame(()=>{ref.current?.focus({preventScroll:true});ref.current?.scrollIntoView({block:'start',behavior:'instant'});});}
  function selectPassage(index){onSelect(index);moveFocus(detailRef);}
  function toggleText(){setLargeText(!largeText);try{localStorage.setItem('trace-large-text',String(!largeText));}catch{}}
  const [query,setQuery]=useState(''),[category,setCategory]=useState('all'),[review,setReview]=useState('all'),[sort,setSort]=useState('position'),[direction,setDirection]=useState('asc'),[page,setPage]=useState(0);
  const rows=useMemo(()=>organizePassages(windows,{query,category,review,sort,direction,threshold,annotations}),[windows,query,category,review,sort,direction,threshold,annotations]);
  const pageCount=Math.max(1,Math.ceil(rows.length/20)),currentPage=Math.min(page,pageCount-1),visible=rows.slice(currentPage*20,(currentPage+1)*20);
  const picked=windows.find(w=>w.index===selected);
  const selectedPosition=rows.findIndex(w=>w.index===selected);
  const filtered=query.trim()||category!=='all'||review!=='all';
  function startReview(){const queue=organizePassages(windows,{review:'flagged',threshold,sort:'score',direction:'desc'});setQuery('');setCategory('all');setReview('flagged');setSort('score');setDirection('desc');setPage(0);if(queue.length)selectPassage((queue.find(w=>annotations[w.index]?.status!=='done')||queue[0]).index);}
  function completeReview(){if(!picked)return;onReviewChange(picked.index,{status:'done'});const remaining=rows.filter(w=>w.index!==picked.index&&annotations[w.index]?.status!=='done');const next=remaining.find(w=>rows.indexOf(w)>selectedPosition)||remaining[0];if(next)selectPassage(next.index);}
  const coverage=analysisCoverage(result.text,windows),flagged=windows.filter(w=>needsReview(w,threshold)).length;
  const reviewed=windows.filter(w=>annotations[w.index]?.status==='done').length;
  const missing=Array.isArray(result.windows)?result.windows.length-windows.length:0;
  const complete=categories.every(([,field])=>validFraction(result[field])!==null)&&Math.abs(categories.reduce((n,[,field])=>n+result[field],0)-1)<.015;
  const resetFilters=()=>{setQuery('');setCategory('all');setReview('all');setPage(0);};
  const changeSort=field=>{if(sort===field)setDirection(direction==='asc'?'desc':'asc');else{setSort(field);setDirection(field==='score'?'desc':'asc');}setPage(0);};
  function exportRows(){
    const cell=value=>{const s=String(value??'');return '"'+(/^[=+@\-\t\r]/.test(s)?"'"+s:s).replaceAll('"','""')+'"';};
    const records=[['Passage','Classification','Assistance score','Confidence','Words','Review status','Notes','Text'],...rows.map(w=>[w.index+1,w.label,assistanceScore(w),w.confidence,wordCount(w.text),annotations[w.index]?.status||'unreviewed',annotations[w.index]?.note||'',w.text])];
    const url=URL.createObjectURL(new Blob(['\uFEFF'+records.map(r=>r.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='trace-passages.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return <div className={`analysis-workspace ${largeText?'large-reading':''}`}>
    <div className="analysis-overview"><div className="analysis-verdict"><h2>{result.headline||result.prediction_short||'Analysis complete'}</h2><p>{result.prediction||'Review individual passage labels and scores below.'}</p><button className="button primary start-review-action" disabled={!flagged} onClick={startReview}>Review flagged passages ({flagged})<ArrowRight size={17}/></button><div className="report-actions"><button className="button" onClick={onCopy}><Copy size={15}/>Copy feedback</button><button className="button" onClick={onDownload}><Download size={15}/>Download report</button></div></div>
      <div className="analysis-composition"><h3>Document composition</h3>{complete&&<div className="composition-bar" aria-label="Document classification breakdown">{categories.map(([id,field])=><span key={id} className={'bar-'+id} style={{width:result[field]*100+'%'}}/>)}</div>}<div className="composition-values">{categories.map(([id,field,label])=><div key={id}><span><i className={`swatch ${id}`}/>{label}</span><strong>{formatPercent(result[field])}</strong></div>)}</div><p className="note">Shares of classified text, not probability of authorship.{!complete&&' A complete, consistent breakdown was not returned.'}</p></div>
    </div>
    <div className="analysis-facts"><span><strong>{windows.length}</strong> mapped passages</span><span><strong>{formatPercent(coverage)}</strong> text coverage</span><span><strong>{flagged}</strong> meet review threshold</span><span><Check size={14}/><strong>{reviewed}/{windows.length}</strong> reviewed</span><span className="model-stamp">{result.traceModel||'Model unspecified'} / v{result.version||'?'}</span></div>
    {(missing>0||coverage!==null&&coverage<.99)&&<p className="mapping-notice" role="status">{missing>0?`${missing} returned passage(s) could not be safely mapped. `:''}Unmatched text has no passage label. Read the full document before interpreting these results.</p>}
    <div className="review-start"><div><h2>Review your passages</h2><p>Choose a passage, read the suggestions, then mark it reviewed.</p></div></div>
    <div className="map-disclosure"><button className="map-toggle" aria-expanded={mapOpen} aria-controls="passage-map-content" onClick={()=>setMapOpen(!mapOpen)}><ChartNoAxesCombined size={20}/><span>{mapOpen?'Hide passage map':'Show passage map'}<small>Explore the results in 2D or 3D</small></span><ChevronDown className={mapOpen?'expanded':''} size={18}/></button><div id="passage-map-content" hidden={!mapOpen}><PassageMap windows={rows} selected={selected} onSelect={selectPassage} threshold={threshold} documentLength={result.text.length}/></div></div>
    <div className="analysis-body"><div className="analysis-explorer">
      <section ref={listRef} tabIndex="-1" className="passage-organizer" aria-labelledby="organizer-heading"><div className="section-title"><h2 id="organizer-heading">Passages</h2><button className="button" onClick={exportRows} disabled={!rows.length}><Download size={14}/>Export CSV</button></div>
        <div className="explorer-controls"><label className="passage-search"><span>Search passages or notes</span><div><Search size={16}/><input aria-label="Search passages or notes" type="search" placeholder="Find a phrase or note…" value={query} onChange={e=>{setQuery(e.target.value);setPage(0);}}/></div></label><label>Classification<select aria-label="Filter classification" value={category} onChange={e=>{setCategory(e.target.value);setPage(0);}}><option value="all">All classifications</option>{categories.map(([id,,label])=><option key={id} value={id}>{label}</option>)}<option value="unknown">Unclassified</option></select></label><label>Review<select aria-label="Filter review status" value={review} onChange={e=>{setReview(e.target.value);setPage(0);}}><option value="all">All passages</option><option value="flagged">Meets threshold</option>{statuses.map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label></div>
        <div className="organizer-toolbar"><label>Sort by<select aria-label="Sort passages" value={sort} onChange={e=>{setSort(e.target.value);setDirection(e.target.value==='score'?'desc':'asc');setPage(0);}}><option value="position">Document order</option><option value="score">AI-assistance score</option><option value="words">Word count</option><option value="label">Classification</option><option value="status">Review status</option></select></label><button className="button sort-direction" aria-label={direction==='asc'?'Sort descending':'Sort ascending'} onClick={()=>setDirection(direction==='asc'?'desc':'asc')}>{direction==='asc'?<ArrowUp size={16}/>:<ArrowDown size={16}/>}<span>{direction==='asc'?'Ascending':'Descending'}</span></button>{filtered&&<button className="text-button" onClick={resetFilters}>Clear filters</button>}</div>
        <details className="review-filter-settings"><summary>Adjust which passages are flagged</summary><div className="explorer-options"><label>Review threshold<select aria-label="Analysis review threshold" value={threshold} onChange={e=>setThreshold(+e.target.value)}><option value="0.2">More passages (score 0.20+)</option><option value="0.5">Moderate signals (score 0.50+)</option><option value="0.8">Strong signals (score 0.80+)</option></select></label><p>Changes review flags and copied feedback. No new scan.</p></div></details>
        <p className="score-explanation">Scores run from 0 to 1. Higher means more detected AI assistance, not a probability of authorship.</p>
        <div className="table-scroll" role="region" aria-label="Sortable passage results">
          <table className="passage-table"><caption>{rows.length} of {windows.length} passages. Select a passage to read it. Missing scores sort last.</caption>
            <thead><tr>{[['position','Passage'],['label','Classification'],['score','Score'],['words','Words'],['status','Status']].map(([id,label])=><th key={id} scope="col" aria-sort={sort===id?(direction==='asc'?'ascending':'descending'):'none'}><button onClick={()=>changeSort(id)}>{label}{sort===id?(direction==='asc'?<ArrowUp size={14}/>:<ArrowDown size={14}/>):<ArrowUpDown size={14}/>}</button></th>)}</tr></thead>
            <tbody>{visible.map(w=><tr key={w.index} className={selected===w.index?'is-selected':''}>
              <td><button className="passage-row-button" aria-label={`Inspect passage ${w.index+1}`} aria-pressed={selected===w.index} onClick={()=>selectPassage(w.index)}><strong>P{w.index+1}</strong><span>{w.text}</span><ChevronRight size={16}/></button></td>
              <td data-label="Classification"><span className={`classification-mark ${w.kind}`}>{w.label||'Unclassified'}</span></td>
              <td data-label="AI score" className="numeric">{scoreLabel(w)}</td>
              <td data-label="Words" className="numeric">{wordCount(w.text)}</td>
              <td data-label="Status"><span className={'review-state '+(annotations[w.index]?.status||'unreviewed')}>{statuses.find(([id])=>id===(annotations[w.index]?.status||'unreviewed'))?.[1]}</span></td>
            </tr>)}</tbody>
          </table>
        </div>
        {!rows.length&&<div className="explorer-empty"><p>{windows.length?'No passages match these filters.':'No verifiable passages were returned.'}</p></div>}
        <div className="explorer-footer"><span>{rows.length} passages in this view</span>{pageCount>1&&<div><button disabled={!currentPage} onClick={()=>setPage(currentPage-1)}>Previous</button><span>{currentPage+1} / {pageCount}</span><button disabled={currentPage===pageCount-1} onClick={()=>setPage(currentPage+1)}>Next</button></div>}</div>
      </section>
    </div><div ref={detailRef} tabIndex="-1" aria-label="Passage reading panel" className="review-detail-anchor"><div className="reading-preferences"><button className="button" aria-pressed={largeText} onClick={toggleText}><Type size={17}/>Larger text</button></div>{picked&&selectedPosition<0&&<p className="filtered-selection">This passage is outside your current filters. <button className="text-button" onClick={resetFilters}>Show all passages</button></p>}<ReviewDetail passage={picked} annotation={annotations[selected]} onChange={onReviewChange} onOpenDocument={onOpenDocument} onBack={()=>moveFocus(listRef)} onPrevious={()=>selectPassage(rows[selectedPosition-1].index)} onNext={()=>selectPassage(rows[selectedPosition+1].index)} hasPrevious={selectedPosition>0} hasNext={selectedPosition>=0&&selectedPosition<rows.length-1} onComplete={completeReview} saveStatus={saveStatus}/></div></div>
    <p className="analysis-caveat">Detection is an estimate. Editing suggestions are local writing checks, not explanations of the model’s decision. Review sources and draft history before drawing conclusions.</p>
  </div>;
}
