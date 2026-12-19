import test from 'node:test';
import assert from 'node:assert/strict';
import {segments,kind,recommendations,wordCount,assistanceScore,needsReview,feedbackBlock,formatPercent,analysisCoverage,organizePassages} from '../src/analysis.js';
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
