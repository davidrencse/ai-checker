import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';

const live = process.argv.includes('--live');
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const context = await browser.newContext({ viewport: { width: 1440, height: 1050 }, permissions: ['clipboard-read', 'clipboard-write'] });
const page = await context.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
let rereads = 0, noteRequests = 0, crossCheckFails = false, submissions = 0, sourceRequests = 0, balanceFailure = false;
let scenario='normal';

if (!live) await page.route('**/api/**', async route => {
  const path = new URL(route.request().url()).pathname;
  const json = data => route.fulfill({ json: data });
  if (path === '/api/status') return json({ connected: true, models: ['default', 'pangram-4'] });
  if (path === '/api/credits') return balanceFailure ? route.fulfill({ contentType: 'text/html', body: '<html>Old server</html>' }) : json({ purchased_balance_usd: '10.00000', subscription_included_balance_usd: '2.50000', available_balance_usd: '12.50000', usage: { month: '2026-12', total_requests: 3, total_cost_usd: '0.45000' } });
  if (path === '/api/analyze') {
    submissions++;
    const { text, model } = route.request().postDataJSON();
    const paragraphs = text.split('\n\n');
    globalThis.fixture = { stage: 'STAGE_SUCCESS', text, version: '4.1', headline: 'Mixed writing', prediction: 'The example contains human-written and AI-assisted passages.', prediction_short: 'Mixed', fraction_ai: .4, fraction_ai_assisted: .3, fraction_human: .3, windows: paragraphs.map((text, i) => ({ text, label: ['Human Written', 'AI-Generated', 'AI-Assisted'][i] || 'Human Written', confidence: 'High', ai_assistance_score: [.02, .96, .55][i] ?? .02, is_humanized: i === 2, class_probabilities: i === 1 ? [.01, .04, .95] : [.8, .15, .05] })) };
    assert.equal(model, 'pangram-4');
    if(scenario==='missing'){delete globalThis.fixture.fraction_ai;globalThis.fixture.windows.forEach(w=>delete w.ai_assistance_score);}
    if(scenario==='unmapped')globalThis.fixture.windows=[{text:'This passage was never in the input.',label:'AI-Generated',ai_assistance_score:.9}];
    return json({ token: 'fixture' });
  }
  if (path === '/api/analysis/fixture') return json(globalThis.fixture);
  if (path === '/api/crosscheck') { rereads++; globalThis.rereadItems = route.request().postDataJSON().items; return crossCheckFails ? route.fulfill({ status: 402, json: { error: 'Your Pangram account needs more credits.' } }) : json({ token: 'reread' }); }
  if (path === '/api/crosscheck/reread') { await new Promise(r => setTimeout(r, 300)); return json({ done: true, items: globalThis.rereadItems.map(({ id, text }) => ({ id, result: { windows: [{ text, label: id.startsWith('1:') ? 'AI-Generated' : 'Human Written', ai_assistance_score: id.startsWith('1:') ? .92 : .08 }] } })) }); }
  if (path === '/api/notes') { noteRequests++; const { passages } = route.request().postDataJSON(); return json({ summary: 'The bakery scenes are specific; the middle paragraph is not.', model: 'claude-opus-5-6', dropped: 1, passages: Object.fromEntries(passages.map(p => [p.index, p.index === 1 ? [{ id: 'claude-0', priority: 'High', title: 'Connect this to the bakery', body: 'This paragraph leaves the bakery behind. Name what the shop does for the street.', evidence: 'essential hubs of economic activity' }] : []])) }); }
  if (path === '/api/sources') { sourceRequests++; return json({ plagiarism_detected: true, percent_plagiarized: 12.5, plagiarized_content: [{ source_url: 'https://example.com/reference', matched_text: 'Example source match for browser verification.', similarity_score: .85 }] }); }
  throw new Error('Unexpected API route: ' + path);
});

try {
  await page.goto('http://localhost:3000');
  await expect(page.getByText('Pangram connected', { exact: true })).toBeVisible({ timeout: 60000 });
  await expect(page.getByRole('button', { name: 'Analyze text', exact: true })).toBeDisabled();
  await page.evaluate(() => document.fonts.ready);
  if (!live) {
    await expect(page.getByRole('button', { name: /API balance/ })).toContainText('$12.50');
    await expect(page.getByRole('button', { name: /API balance/ })).toContainText('$0.45 used');
    mkdirSync('artifacts', { recursive: true });
    await page.screenshot({ path: 'artifacts/desktop.png', fullPage: true });
  }
  await page.getByRole('button', { name: 'Try an example' }).click();
  await expect(page.getByRole('radio', { name: /Thorough/ })).toBeChecked();
  if (live) await page.getByRole('radio', { name: /Quick/ }).check();
  await page.getByRole('button', { name: 'Analyze text', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Copy edit prompt', exact: true })).toBeVisible({ timeout: 210000 });
  if (!live) {
    // P2 holds up and P3 changes once read alone, so P3 drops below the review threshold.
    const deeper = page.getByRole('region', { name: 'Deeper review' });
    await expect(deeper).toContainText('1 of 2 re-read passages gave mixed readings');
    assert.deepEqual(globalThis.rereadItems.map(i => i.id).sort(), ['1:alone', '2:alone']);
    await expect(page.getByRole('button', { name: /Review flagged passages \(1\)/ })).toBeVisible();
    await deeper.getByRole('button', { name: 'Show inconclusive' }).click();
    await expect(page.locator('.passage-row')).toHaveCount(1);
    await expect(page.locator('.readings')).toContainText('Mixed readings');
    await expect(page.locator('.readings')).toContainText('0.32');
    await page.screenshot({ path: 'artifacts/double-check.png', fullPage: true });
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await page.getByRole('button', { name: 'Find and filter' }).click();
    await page.getByLabel('Analysis review threshold').selectOption('0.2');
    await expect(page.getByRole('button',{name:/Show passage map/})).toHaveAttribute('aria-expanded','false');
    await page.setViewportSize({width:375,height:844});
    await page.evaluate(()=>window.scrollTo(0,0));
    const startReview = page.getByRole('button',{name:/Review flagged passages/});
    await expect(startReview).toBeInViewport({ratio:1});
    await startReview.click();
    const reading = page.getByRole('complementary',{name:'Selected passage'});
    await expect(reading.getByRole('heading',{name:'Passage 2',exact:true})).toBeInViewport();
    await reading.getByRole('button',{name:'Mark reviewed & continue'}).click();
    await expect(reading.getByRole('heading',{name:'Passage 3',exact:true})).toBeInViewport();
    await reading.getByRole('button',{name:'Back to passages'}).click();
    await expect(page.getByRole('region',{name:'Passages',exact:true})).toBeFocused();
    await page.getByLabel('Filter review status').selectOption('all');
    await page.setViewportSize({width:1440,height:1050});
    await page.evaluate(()=>window.scrollTo(0,0));
    await page.screenshot({path:'artifacts/analysis-readable.png',fullPage:true});
    await page.getByRole('button',{name:/Show passage map/}).click();
    await expect(page.getByRole('heading',{name:'The shape of your draft'})).toBeVisible();
    await expect(page.locator('.passage-row')).toHaveCount(3);
    await page.getByLabel('Sort passages').selectOption('position');
    await page.getByLabel('Sort passages').selectOption('score');
    await expect(page.locator('.passage-row').first()).toContainText('AI-Generated');
    await page.getByRole('button',{name:/^Read passage 2:/}).click();
    await expect(page.locator('.suggestion-list q').first()).toContainText('rapidly evolving landscape');
    await page.getByRole('button',{name:'Get edit notes'}).click();
    await expect(page.locator('.suggestion-list q').first()).toHaveText('essential hubs of economic activity');
    await expect(page.getByRole('region',{name:'Deeper review'})).toContainText('1 note removed for misquoting the draft');
    await page.getByLabel('Passage review status').selectOption('revising');
    await page.getByLabel('Passage notes',{exact:true}).fill('Ask the bakery owner for a concrete example.');
    await expect(page.getByText('Review saved in this browser.',{exact:true})).toBeVisible();
    await page.getByLabel('Search passages or notes').fill('bakery owner');
    await expect(page.locator('.passage-row')).toHaveCount(1);
    await page.getByLabel('Search passages or notes').fill('');
    await page.getByLabel('Filter classification').selectOption('human');
    await expect(page.locator('.passage-row')).toHaveCount(1);
    await expect(page.locator('.filtered-selection')).toContainText('outside your current filters');
    await page.getByLabel('Filter classification').selectOption('all');
    const csv=page.waitForEvent('download');await page.getByRole('button',{name:'Export CSV'}).click();
    const csvFile=await csv;assert.equal(csvFile.suggestedFilename(),'trace-passages.csv');
    const csvText=readFileSync(await csvFile.path(),'utf8');assert.match(csvText,/Ask the bakery owner/);assert.match(csvText,/"0.94","0.96","Readings agree"/);
    await page.screenshot({path:'artifacts/analysis-2d.png',fullPage:true});
    await page.getByRole('button',{name:'3D',exact:true}).click();
    const before=await page.locator('.chart-floor').getAttribute('points');
    await page.getByLabel('3D rotation').fill('0.5');
    assert.notEqual(await page.locator('.chart-floor').getAttribute('points'),before);
    await page.getByRole('button',{name:'Reset 3D view'}).click();
    await page.screenshot({path:'artifacts/analysis-3d.png',fullPage:true});
    await page.getByRole('button',{name:/Passage 1: Human Written, score/}).focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('complementary',{name:'Selected passage'}).getByRole('heading',{name:'Passage 1',exact:true})).toBeVisible();
    for(const viewport of [{width:375,height:844},{width:844,height:390}]){
      await page.setViewportSize(viewport);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false,'Results should fit '+viewport.width);
      if(viewport.width===375){
        const score=await page.locator('.passage-row').first().locator('.row-score').boundingBox();
        assert.ok(score.x>=0&&score.x+score.width<=375,'Mobile score fits without sideways scrolling');
        await page.screenshot({path:'artifacts/analysis-mobile.png',fullPage:true});
      }
    }
    await page.setViewportSize({width:1440,height:1050});
    assert.deepEqual([submissions,rereads,noteRequests],[1,1,1],'Review interactions must not submit paid work');
  }
  await page.getByRole('button',{name:'Document & feedback',exact:true}).click();
  const passages = page.locator('.passage');
  const passageCount = await passages.count();
  assert.ok(passageCount > 0, 'Expected passage boxes');
  await passages.first().click();
  await expect(page.getByRole('heading', { name: 'Editing notes' })).toBeVisible();
  await page.getByText('Detector details', { exact: true }).click();
  await expect(page.getByText('AI-assistance score', { exact: true })).toBeVisible();
  const sensitivity = page.getByLabel('Which passages need feedback?');
  await sensitivity.selectOption('0.8');
  if (!live) {
    await expect(page.locator('.passage.review')).toHaveCount(1);
    await expect(page.getByLabel('Copyable feedback')).toContainText('AI-assistance score: 0.94 (median of 2 readings)');
    assert.equal(submissions, 1, 'Changing review options must not send another paid scan');
    await sensitivity.selectOption('0.2');
    await expect(page.locator('.passage.review')).toHaveCount(2);
  }
  await page.getByRole('button', { name: 'Copy edit prompt', exact: true }).click();
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(clipboard.replace(/\r\n/g, '\n'), await page.getByLabel('Copyable feedback').inputValue());
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download report' }).click();
  const reportFile=await download;assert.equal(reportFile.suggestedFilename(), 'trace-report.json');
  if(!live){const report=JSON.parse(readFileSync(await reportFile.path(),'utf8'));assert.equal(report.traceReview['1'].status,'revising');assert.equal(report.windows[1].ai_assistance_score,.96,'Reports keep the score Pangram returned');assert.ok(report.traceCrossCheck.readings['2'].alone&&report.traceNotes.summary);}
  if (!live) {
    await page.getByRole('button', { name: 'Check sources (uses credits)', exact: true }).click();
    await expect(page.getByRole('link', { name: 'https://example.com/reference' })).toBeVisible();
    assert.equal(sourceRequests, 1);
    await page.screenshot({ path: 'artifacts/results.png', fullPage: true });
  }
  await page.reload();
  await page.getByRole('button', { name: 'Saved history', exact: true }).click();
  await expect(page.locator('.history-row')).toHaveCount(1);
  await page.locator('.history-row').first().click();
  if(!live){
    await page.getByRole('button',{name:/^Read passage 2:/}).click();
    await expect(page.getByLabel('Passage notes',{exact:true})).toHaveValue('Ask the bakery owner for a concrete example.');
    await expect(page.getByLabel('Passage review status')).toHaveValue('revising');
    await expect(page.locator('.readings')).toContainText('Readings agree');
  }
  await page.getByRole('button',{name:'Document & feedback',exact:true}).click();
  await expect(passages).toHaveCount(passageCount);
  if (!live) {
    await page.evaluate(async () => {
      const request = indexedDB.open('trace-workspace', 1);
      const db = await new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      const existing = await new Promise(resolve => { const r = db.transaction('analyses').objectStore('analyses').getAll(); r.onsuccess = () => resolve(r.result[0]); });
      await new Promise((resolve, reject) => { const tx = db.transaction('analyses', 'readwrite'); for (let i = 0; i < 25; i++) tx.objectStore('analyses').put({ ...existing, id: 'seed-' + i, title: 'Saved draft ' + (i + 1) }); tx.oncomplete = resolve; tx.onerror = () => reject(tx.error); });
      db.close();
    });
    await page.reload();
    await page.getByRole('button', { name: 'Saved history', exact: true }).click();
    await expect(page.locator('.history-row')).toHaveCount(26);
    await page.getByLabel('Search saved documents').fill('Saved draft 25');
    await expect(page.locator('.history-row')).toHaveCount(1);
    await page.getByLabel('Search saved documents').fill('');
    await page.getByLabel('Sort history').selectOption('title');
    await page.getByRole('button', { name: 'Delete saved analysis Saved draft 1', exact: true }).click();
    await expect(page.locator('.history-row')).toHaveCount(25);
    await page.getByRole('button', { name: 'Delete all history', exact: true }).click();
    await expect(page.locator('.history-row')).toHaveCount(25);
    await page.getByRole('button', { name: 'Delete all 25', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'No analyses yet' })).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: 'Saved history', exact: true }).click();
    await expect(page.locator('.history-row')).toHaveCount(0);
    await page.getByRole('button', { name: 'Document', exact: true }).click();
    await page.locator('input[type=file]').setInputFiles({ name: 'draft.md', mimeType: 'text/markdown', buffer: Buffer.from('A short imported draft.') });
    await expect(page.getByLabel('Text to analyze')).toHaveValue('A short imported draft.');
    await expect(page.getByRole('button', { name: 'Analyze text', exact: true })).toBeEnabled();
    await page.getByRole('button', { name: 'New document', exact: true }).click();
    for (const viewport of [{ width: 375, height: 844 }, { width: 844, height: 390 }]) {
      await page.setViewportSize(viewport);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false, 'No horizontal overflow at ' + viewport.width);
      if (viewport.width === 375) await page.screenshot({ path: 'artifacts/mobile.png', fullPage: true });
    }
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.setViewportSize({ width: 1440, height: 1050 });
    const dark = await page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
    assert.equal(dark, 'rgb(16, 16, 16)');
    balanceFailure = true;
    await page.getByRole('button', { name: /API balance/ }).click();
    await page.getByRole('button', { name: 'Refresh balance' }).click();
    await expect(page.getByText(/The local server needs a restart/)).toBeVisible();
    assert.equal(await page.getByText(/JSON.parse/).count(), 0);
    await page.getByRole('button',{name:/API balance/}).click();
    // A failed double-check leaves the first reading usable and can be retried without a new scan.
    crossCheckFails=true;
    await expect(page.getByRole('button',{name:'New document',exact:true})).toHaveCount(0);
    await page.getByRole('button',{name:'Try an example'}).click();
    await page.getByRole('button',{name:'Analyze text',exact:true}).click();
    await expect(page.locator('.step-error')).toContainText('needs more credits');
    await expect(page.locator('.passage-row')).toHaveCount(3);
    crossCheckFails=false;const scans=submissions;
    await page.getByRole('button',{name:'Double-check (uses credits)'}).click();
    await expect(page.getByRole('region',{name:'Deeper review'})).toContainText('gave mixed readings');
    assert.equal(submissions,scans);
    // A quick check does not re-read anything, and the choice is remembered.
    await page.getByRole('button',{name:'New document',exact:true}).click();
    await page.getByRole('radio',{name:/Quick/}).check();
    await page.reload();
    await expect(page.getByRole('radio',{name:/Quick/})).toBeChecked();
    for(const nextScenario of ['missing','unmapped','large']){
      scenario=nextScenario;
      if(scenario!=='missing')await page.getByRole('button',{name:'New document',exact:true}).click();
      const draft=scenario==='large'?Array.from({length:45},(_,i)=>`Passage number ${i+1} has a concrete observation about the neighborhood.`).join('\n\n'):'First passage with a clear observation.\n\nSecond passage with useful evidence.';
      await page.getByLabel('Text to analyze').fill(draft);
      await page.getByRole('button',{name:'Analyze text',exact:true}).click();
      await page.getByRole('button',{name:/Show passage map/}).click();
      await page.getByRole('button',{name:'Find and filter'}).click();
      await expect(page.getByRole('heading',{name:'The shape of your draft'})).toBeVisible();
      if(scenario==='missing'){
        await expect(page.getByRole('heading',{name:'No scored passages to plot'})).toBeVisible();
        await expect(page.locator('.composition-values')).toContainText('Not returned');
        await expect(page.locator('.analysis-composition .composition-bar')).toHaveCount(0);
        await page.getByLabel('Filter review status').selectOption('flagged');
        await expect(page.getByText('No passages match these filters.',{exact:true})).toBeVisible();
        await page.getByRole('button',{name:'Clear filters',exact:true}).click();
        await expect(page.locator('.passage-row')).toHaveCount(2);
      }else if(scenario==='unmapped'){
        await expect(page.locator('.mapping-notice')).toContainText('could not be safely mapped');
        await expect(page.getByText('No verifiable passages were returned.',{exact:true})).toBeVisible();
      }else{
        await expect(page.locator('.passage-row')).toHaveCount(20);
        await page.getByRole('button',{name:'Next',exact:true}).click();
        await expect(page.locator('.passage-row').first()).toContainText('Passage number 21');
        await page.getByRole('button',{name:'Next',exact:true}).click();
        await expect(page.locator('.passage-row')).toHaveCount(5);
        await page.getByLabel('Search passages or notes').fill('number 2 has');
        await expect(page.locator('.passage-row')).toHaveCount(1);
      }
    }
  }
  if(!live)assert.equal(rereads,3,'Quick checks must not re-read passages');
  assert.deepEqual(errors, []);
  const result = { mode: live ? 'live' : 'fixtures', passageBoxes: passageCount, clipboard: true, reportDownload: true, persistentHistory: true, unlimitedHistory: !live, sourceCheckUI: !live, doubleCheck: !live, editNotes: !live, quickCheck: !live, creditErrorRecovery: !live, responsive: !live, charts2D3D:!live, sortingFiltering:!live, savedReviewNotes:!live, csvExport:!live, missingData:!live, pagination:!live, pageErrors: errors };
  writeFileSync(live ? 'artifacts/live-verification.json' : 'artifacts/verification.json', JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
} finally { await browser.close(); }
