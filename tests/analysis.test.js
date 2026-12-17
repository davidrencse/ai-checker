import test from 'node:test';
import assert from 'node:assert/strict';
import {segments,kind,recommendations,wordCount,assistanceScore,needsReview,feedbackBlock} from '../src/analysis.js';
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
