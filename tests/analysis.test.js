import test from 'node:test';
import assert from 'node:assert/strict';
import {segments,kind,recommendations,wordCount,assistanceScore,needsReview,feedbackBlock,formatPercent,analysisCoverage,organizePassages,splitPassage,crossCheckPlan,collectReadings,compareReadings,enrichPassages,passageNotes,documentScore} from '../src/analysis.js';
test('repeated windows map to different locations',()=>{const text='Hello. Hello.';const mapped=segments(text,[{text:'Hello.',label:'AI-Generated'},{text:'Hello.',label:'Human'}]);assert.deepEqual(mapped.map(w=>[w.start,w.end]),[[0,6],[7,13]]);});
test('unicode text is matched without offset corruption',()=>{const text='😀 Hello world.';assert.equal(segments(text,[{text:'Hello world.',start_index:2,end_index:14,label:'Human'}])[0].start,3);});
test('unmatched or overlapping passages cannot highlight unrelated text',()=>{assert.equal(segments('Original text.',[{text:'Different text.',start_index:0,end_index:14}]).length,0);});
test('missing passage arrays and malformed entries do not break document results',()=>{assert.deepEqual(segments('Draft',null),[]);assert.deepEqual(segments('Draft',[null,'invalid']),[]);});
test('classifications preserve AI assistance distinction',()=>{assert.equal(kind('Moderately AI-Assisted'),'assisted');assert.equal(kind('Human'),'human');assert.equal(kind('AI-Generated'),'ai');assert.equal(kind('Unknown'),'unknown');});
test('recommendations use actual writing patterns',()=>{assert.equal(recommendations('Studies show that numerous changes matter.','AI-Generated')[0].title,'Give the claim something to stand on');assert.equal(wordCount('  Hello\nworld.  '),2);});
test('sensitivity filters returned scores without mutating labels',()=>{
  const w={text:'A draft.',label:'AI-Assisted',ai_assistance_score:.45};
  assert.equal(needsReview(w,.2),true);assert.equal(needsReview(w,.5),false);assert.equal(needsReview(w,.45),true);assert.equal(w.label,'AI-Assisted');
});
test('missing and invalid scores cannot be presented as scores or thresholded',()=>{
  for(const score of [undefined,null,'0.8',NaN,Infinity,-.1,1.1]){assert.equal(assistanceScore({ai_assistance_score:score}),null);assert.equal(needsReview({ai_assistance_score:score},.2),false);}
  assert.equal(assistanceScore({ai_assistance_score:0}),0);
});
test('copyable feedback includes only scored passages meeting the review threshold',()=>{
  const windows=[{index:0,text:'Studies show significant changes.',label:'AI-Assisted',confidence:'Medium',ai_assistance_score:.6},{index:1,text:'Keep this passage.',label:'Human',ai_assistance_score:0}];
  const block=feedbackBlock('Draft',windows,.5);
  assert.match(block,/Studies show significant changes/);assert.match(block,/Give the claim something to stand on/);assert.match(block,/AI-assistance score: 0.60/);assert.doesNotMatch(block,/Keep this passage/);assert.match(feedbackBlock('Draft',windows,.8),/No scored passages/);
});
test('verified offsets disambiguate identical passages and out-of-order responses',()=>{
  const text='Same. Other. Same.';
  const windows=[{text:'Same.',start_index:13,end_index:18,label:'AI-Generated'},{text:'Same.',start_index:0,end_index:5,label:'Human Written'}];
  assert.deepEqual(segments(text,windows).map(w=>[w.index,w.start,w.end]),[[1,0,5],[0,13,18]]);
  assert.equal(segments(text,[{text:'Same.',start_index:6,end_index:11}]).length,0);
});
test('code-point offsets preserve repeated Unicode text and exact spans',()=>{
  const text='😀 Same. Same.';
  assert.equal(segments(text,[{text:'Same.',start_index:8,end_index:13}])[0].start,9);
  const mapped=segments('ABC DEF',[{text:'ABC DEF',start_index:0,end_index:7},{text:'DEF',start_index:4,end_index:7}]);
  assert.equal(mapped.length,1);
});
test('missing fractions stay unknown and small nonzero fractions are not rounded away',()=>{
  for(const value of [null,undefined,NaN,Infinity,'0.5',-1,2])assert.equal(formatPercent(value),'Not returned');
  assert.equal(formatPercent(0),'0%');assert.equal(formatPercent(.004),'0.4%');
  assert.equal(analysisCoverage('ABC DEF',[{text:'ABC'}]),.5);
});
test('suggestions quote exact evidence and avoid unrelated keyword matches',()=>{
  const text='Studies show significant gains. We are leveraging their full potential.';
  for(const note of recommendations(text).filter(n=>n.evidence))assert.equal(text.slice(note.start,note.end),note.evidence);
  assert.equal(recommendations('The landscape painting hangs above the chair.')[0].id,'keep');
  assert.equal(kind('chair'),'unknown');
  assert.equal(recommendations('This is a simple sentence.','AI-Generated')[0].id,'keep');
});
test('unfinished long sentences receive targeted length feedback',()=>{
  const text=Array(40).fill('word').join(' ');
  const note=recommendations(text).find(n=>n.id==='sentence');assert.ok(note);assert.match(note.body,/40 words/);assert.equal(note.evidence,text);
});
test('sorting is numeric and stable, missing scores always come last, filters search notes',()=>{
  const rows=segments('One. Two words. Three.',[{text:'One.',ai_assistance_score:.9,label:'AI-Generated'},{text:'Two words.',ai_assistance_score:.1,label:'Human Written'},{text:'Three.',label:'AI-Assisted'}]);
  assert.deepEqual(organizePassages(rows,{sort:'score',direction:'desc'}).map(w=>w.index),[0,1,2]);
  assert.deepEqual(organizePassages(rows,{sort:'score'}).map(w=>w.index),[1,0,2]);
  assert.equal(organizePassages(rows,{sort:'words',direction:'desc'})[0].index,1);
  assert.deepEqual(organizePassages(rows,{review:'flagged',threshold:.5}).map(w=>w.index),[0]);
  const annotations={1:{status:'done',note:'Verify the bakery source'}};
  assert.deepEqual(organizePassages(rows,{query:'BAKERY',review:'done',annotations}).map(w=>w.index),[1]);
  assert.equal(rows[0].index,0);
});

const prose=(n,tag='word')=>Array.from({length:n/10},(_,i)=>`Sentence ${i} has ${Array(6).fill(tag).join(' ')} here.`).join(' ');
const draft=(...parts)=>{const text=parts.map(p=>p.text).join('\n\n');return {text,windows:segments(text,parts)};};
const reading=(score,label,text='some text')=>({windows:[{text,label,ai_assistance_score:score}]});
test('passages split at the sentence nearest the middle, only when both halves are long enough',()=>{
  const text=prose(120),[a,b]=splitPassage(text);
  assert.equal(a+b,text);assert.ok(Math.abs(wordCount(a)-wordCount(b))<=10);
  assert.equal(splitPassage(prose(90)),null);assert.equal(splitPassage(Array(200).fill('word').join(' ')),null);
});
test('double-check skips confident human passages and spends nothing on ones too short to re-read',()=>{
  const {text,windows}=draft({text:prose(60,'a'),label:'Human Written',confidence:'High',ai_assistance_score:.02},{text:prose(120,'b'),label:'AI-Generated',confidence:'High',ai_assistance_score:.97},{text:'Too short to say.',label:'AI-Assisted',ai_assistance_score:.5},{text:prose(60,'c'),label:'Human Written',confidence:'Low',ai_assistance_score:.1});
  const plan=crossCheckPlan(text,windows);
  assert.deepEqual(plan.checked.sort(),[1,3]);assert.deepEqual(plan.tooShort,[2]);
  assert.deepEqual(plan.items.map(i=>i.id).sort(),['1:alone','1:half1','1:half2','3:alone']);
  assert.equal(plan.units,2+1+1+1);
});
test('a draft that is one passage is never re-read whole, and long drafts stay within the job limit',()=>{
  const one=draft({text:prose(120),label:'AI-Generated',ai_assistance_score:.9});
  assert.deepEqual(crossCheckPlan(one.text,one.windows).items.map(i=>i.id),['0:half1','0:half2']);
  const many=draft(...Array.from({length:400},(_,i)=>({text:prose(120,'w'+i),label:'AI-Generated',ai_assistance_score:.9})));
  const plan=crossCheckPlan(many.text,many.windows);
  assert.ok(plan.units<=900&&plan.items.length<=1000);assert.equal(plan.checked.length+plan.overLimit.length,400);
});
test('agreeing readings are stable and use the median without changing the returned score',()=>{
  const w={kind:'ai',label:'AI-Generated',ai_assistance_score:.96};
  const {readings}=collectReadings({checked:[0]},[{id:'0:alone',result:reading(.9,'AI-Generated')},{id:'0:half1',result:reading(.8,'AI-Generated')},{id:'0:half2',result:reading(.88,'AI-Generated')}]);
  const check=compareReadings(w,readings[0]);
  assert.equal(check.stable,true);assert.equal(check.score,.9);assert.equal(check.strongerHalf,null);
  const [enriched]=enrichPassages([{...w,index:0}],{traceCrossCheck:{readings}});
  assert.equal(assistanceScore(enriched),.9);assert.equal(documentScore(enriched),.96);assert.equal(enriched.label,'AI-Generated');
});
test('a changed label or wide spread is reported as mixed, and the stronger half is located',()=>{
  const w={kind:'ai',ai_assistance_score:.9};
  assert.equal(compareReadings(w,{alone:{score:.85,kind:'assisted',size:9}}).stable,false);
  assert.equal(compareReadings(w,{alone:{score:.5,kind:'ai',size:9}}).stable,false);
  const check=compareReadings(w,{halves:[{score:.05,kind:'human',size:100},{score:.95,kind:'ai',size:100}]});
  assert.equal(check.stable,false);assert.equal(check.strongerHalf,'second');
  assert.equal(needsReview({ai_assistance_score:.9,crossCheck:compareReadings(w,{alone:{score:.02,kind:'human',size:9},halves:[{score:.1,kind:'human',size:9},{score:.1,kind:'human',size:9}]})},.5),false);
});
test('missing re-reads and missing scores never become zero',()=>{
  const {readings,failed}=collectReadings({checked:[0,1]},[{id:'0:half1',result:reading(.9,'AI-Generated')},{id:'1:alone',result:{windows:[{text:'x',label:'AI-Generated'}]}}]);
  assert.deepEqual(failed,[0]);assert.equal(readings[0],undefined);
  const check=compareReadings({kind:'ai',ai_assistance_score:.7},readings[1]);
  assert.equal(check.score,.7);assert.equal(check.spread,null);assert.equal(check.readings[1].score,null);
  assert.deepEqual(collectReadings({checked:[0]},undefined).failed,[0]);
});
test('Claude notes replace the wording checks and mixed readings reach the copied feedback',()=>{
  const w={index:0,text:'Studies show gains.',kind:'ai',label:'AI-Generated',ai_assistance_score:.9};
  const [e]=enrichPassages([w],{traceCrossCheck:{readings:{0:{alone:{score:.6,kind:'assisted',size:5}}}},traceNotes:{passages:{0:[{id:'claude-0',priority:'High',title:'Name the study',body:'Say which one.',evidence:'Studies show'}]}}});
  const block=feedbackBlock('Draft',[e],.5);
  assert.match(block,/Name the study/);assert.doesNotMatch(block,/Give the claim/);assert.match(block,/0\.75 \(median of 2 readings\)\nDouble-check: readings disagreed/);
  assert.equal(passageNotes({...w,notes:[]})[0].title,'No edit needed');assert.equal(passageNotes(w)[0].id,'evidence');
  assert.deepEqual(organizePassages([{...e,start:0}],{review:'mixed'}).length,1);
});
test('languages without spaces are counted in words, re-read, and billed like any other',()=>{
  const zh='我每天早上都走路去面包店。老板总是记得我要买什么。'.repeat(12),ja='私は毎朝パン屋まで歩いて行きます。店主はいつも私の注文を覚えています。'.repeat(10),th='ฉันเดินไปร้านขนมปังทุกเช้า เจ้าของร้านจำได้เสมอว่าฉันต้องการอะไร '.repeat(12);
  for(const body of [zh,ja,th]) {
    assert.ok(wordCount(body)>=120&&wordCount(body)<=250,String(wordCount(body)));
    const {text,windows}=draft({text:'An opening line.',label:'Human Written',confidence:'High',ai_assistance_score:.01},{text:body.trim(),label:'AI-Generated',ai_assistance_score:.9}),plan=crossCheckPlan(text,windows);
    assert.deepEqual(plan.checked,[1]);assert.deepEqual(plan.tooShort,[]);assert.equal(plan.units,plan.items.reduce((sum,item)=>sum+Math.ceil(wordCount(item.text)/100),0));
    // Thai does not mark where sentences end, so there is no safe place to halve it.
    assert.deepEqual(plan.items.map(i=>i.id),body===th?['1:alone']:['1:alone','1:half1','1:half2']);
    // The long-sentence note is an English rule.
    assert.equal(recommendations(body)[0].id,'keep');
  }
});
test('a few Chinese words do not change how the English around them is counted',()=>{
  assert.equal(wordCount("Well-known, e.g. 3.14 — it's state-of-the-art."),6);assert.equal(wordCount("Well-known, e.g. 3.14 — it's state-of-the-art 北京."),7);
  assert.equal(wordCount('北京 。'),2);assert.equal(wordCount(''),0);assert.equal(wordCount(' \n\t '),0);
});
test('a half is never under the minimum, even when sentences run together',()=>{
  assert.equal(splitPassage('Really?Yes. '.repeat(30)+'word '.repeat(80)+'end.'),null);
});
test('damaged saved notes and readings are ignored instead of breaking the report',()=>{
  const w={index:0,start:0,text:'Studies show gains.',kind:'ai',label:'AI-Generated',ai_assistance_score:.9},good={id:'claude-0',priority:'High',title:'Name the study',body:'Say which one.',evidence:'Studies show'};
  const attach=(passages,readings)=>enrichPassages([w],{traceNotes:{passages},traceCrossCheck:{readings}})[0];
  // The shape FUZZ_SEED=52207235 found, around one note that is still good.
  const e=attach([[null,undefined,[null,'AI-Generated',true],{...good,title:{}},{...good,body:7},{...good,priority:null},{...good,evidence:[]},good]]);
  assert.deepEqual(e.notes,[good]);assert.match(feedbackBlock('Draft',[e],.5),/Name the study/);
  // Losing every note is not "no edit needed"; a list saved empty is.
  assert.equal(passageNotes(attach([[null,undefined]]))[0].id,'evidence');assert.equal(passageNotes(attach([[]]))[0].title,'No edit needed');
  const r={score:.8,kind:'ai',size:9};
  for(const entry of [null,'x',{},{alone:'x'},{alone:{...r,kind:null}},{halves:'ab'},{halves:[null,null]},{halves:[r]},{halves:[r,{...r,size:undefined}]},{halves:[r,{...r,size:0}]}])assert.equal(attach({},{0:entry}).crossCheck,null,JSON.stringify(entry));
  assert.deepEqual(attach({},{0:{alone:r,halves:[null,r]}}).crossCheck.readings.map(x=>x.id),['document','alone']);
});
test('odd fields from Pangram are never printed or mistaken for saved work',()=>{
  const [w]=enrichPassages(segments('Hi there.',[{text:'Hi there.',label:{toString:1},confidence:['High'],ai_assistance_score:.9,notes:[null],crossCheck:{score:0,stable:true}}]),{});
  assert.equal(w.kind,'unknown');assert.equal(assistanceScore(w),.9);assert.equal(w.crossCheck,null);assert.equal(passageNotes(w)[0].id,'keep');
  assert.match(feedbackBlock('Draft',[w],.5),/Classification: Unclassified\nConfidence: Unspecified/);
});
test('a median is only mentioned when there was more than one score',()=>{
  const w={index:0,text:'Studies show gains.',kind:'ai',label:'AI-Generated',ai_assistance_score:.9},block=score=>feedbackBlock('Draft',enrichPassages([w],{traceCrossCheck:{readings:{0:{alone:{score,kind:'ai',size:5}}}}}),.5);
  assert.match(block(.8),/score: 0\.85 \(median of 2 readings\)\n/);assert.match(block(null),/score: 0\.90\nDouble-check: every reading agreed/);
});
test('only passages that disagreement kept out are listed as left out for it',()=>{
  const w=(index,score)=>({index,text:'Passage.',kind:'human',label:'Human Written',ai_assistance_score:score}),alone=score=>({alone:{score,kind:'ai',size:5}});
  const windows=enrichPassages([w(0,.9),w(1,.1),w(2,.1)],{traceCrossCheck:{readings:{0:alone(.02),1:alone(.2),2:alone(null)}}});
  assert.ok(windows.every(x=>x.crossCheck.stable===false));assert.match(feedbackBlock('Draft',windows,.5),/readings disagreed: passage 1\.\n/);
});
