import { chromium, expect } from '@playwright/test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';

const live = process.argv.includes('--live');
const browser = await chromium.launch({ headless: true, channel: 'chrome' });
const context = await browser.newContext({ viewport: { width: 1440, height: 1050 }, permissions: ['clipboard-read', 'clipboard-write'] });
const page = await context.newPage();
const errors = [];
page.on('pageerror', e => errors.push(e.message));
let submissions = 0, sourceRequests = 0, balanceFailure = false;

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
    return json({ token: 'fixture' });
  }
  if (path === '/api/analysis/fixture') return json(globalThis.fixture);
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
  await page.getByRole('button', { name: 'Analyze text', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Copy feedback', exact: true })).toBeVisible({ timeout: 210000 });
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
    await expect(page.getByLabel('Copyable feedback')).toContainText('AI-assistance score: 0.96');
    assert.equal(submissions, 1, 'Changing review options must not send another paid scan');
    await sensitivity.selectOption('0.2');
    await expect(page.locator('.passage.review')).toHaveCount(2);
  }
  await page.getByRole('button', { name: 'Copy feedback', exact: true }).click();
  const clipboard = await page.evaluate(() => navigator.clipboard.readText());
  assert.equal(clipboard.replace(/\r\n/g, '\n'), await page.getByLabel('Copyable feedback').inputValue());
  const download = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Download report' }).click();
  assert.equal((await download).suggestedFilename(), 'trace-report.json');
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
    await page.getByRole('button', { name: 'Delete saved analysis Saved draft 1', exact: true }).click();
    await expect(page.locator('.history-row')).toHaveCount(25);
    await page.getByRole('button', { name: 'Delete all history', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'No analyses yet' })).toBeVisible();
    await page.reload();
    await page.getByRole('button', { name: 'Saved history', exact: true }).click();
    await expect(page.locator('.history-row')).toHaveCount(0);
    await page.getByRole('button', { name: 'Document', exact: true }).click();
    await page.locator('input[type=file]').setInputFiles({ name: 'draft.md', mimeType: 'text/markdown', buffer: Buffer.from('A short imported draft.') });
    await expect(page.getByLabel('Text to analyze')).toHaveValue('A short imported draft.');
    await expect(page.getByRole('button', { name: 'Analyze text', exact: true })).toBeDisabled();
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
  }
  assert.deepEqual(errors, []);
  const result = { mode: live ? 'live' : 'fixtures', passageBoxes: passageCount, clipboard: true, reportDownload: true, persistentHistory: true, unlimitedHistory: !live, sourceCheckUI: !live, creditErrorRecovery: !live, responsive: !live, pageErrors: errors };
  writeFileSync(live ? 'artifacts/live-verification.json' : 'artifacts/verification.json', JSON.stringify(result, null, 2));
  console.log(JSON.stringify(result));
} finally { await browser.close(); }
