import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { verifyNotes } from '../reviewer.js';

const dir = mkdtempSync(join(tmpdir(), 'trace-')), log = join(dir, 'upstream.log'), base = 'http://127.0.0.1:3917';
let server;
const calls = () => readFileSync(log, 'utf8').trim().split('\n').map(line => JSON.parse(line));
const send = async (path, body) => { const r = await fetch(base + path, body && { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); return { status: r.status, data: await r.json() }; };
before(async () => {
  server = spawn(process.execPath, ['--import', './tests/mock-upstream.mjs', 'server.js', '--production'], { env: { ...process.env, PORT: '3917', PANGRAM_API_KEY: 'test', ANTHROPIC_API_KEY: 'test', MOCK_LOG: log }, stdio: ['ignore', 'pipe', 'inherit'] });
  await new Promise((resolve, reject) => { server.stdout.once('data', resolve); server.once('exit', code => reject(new Error('Server exited: ' + code))); });
});
after(() => { server.kill(); rmSync(dir, { recursive: true, force: true }); });

test('double-check submits one bulk job, reports progress, then returns readings without task IDs', async () => {
  const items = [{ id: '0:alone', text: 'One.' }, { id: '0:half1', text: 'Two.' }];
  const { data } = await send('/api/crosscheck', { items, model: 'pangram-4' });
  assert.deepEqual(calls().find(c => c.path === '/bulk').body, { items, model: 'pangram-4' });
  assert.deepEqual((await send('/api/crosscheck/' + data.token)).data, { done: false, completed: 1, total: 2 });
  const finished = (await send('/api/crosscheck/' + data.token)).data;
  assert.equal(finished.done, true); assert.deepEqual(Object.keys(finished.items[0]), ['id', 'result']);
  assert.equal((await send('/api/analysis/' + data.token)).status, 404, 'A double-check token is not an analysis token');
});
test('double-check rejects empty, duplicate and oversized jobs and unavailable models', async () => {
  const item = { id: 'a', text: 'One.' };
  for (const items of [undefined, [], [item, item], [{ id: 'a', text: ' ' }], Array.from({ length: 1001 }, (_, i) => ({ id: String(i), text: 'x' }))]) assert.equal((await send('/api/crosscheck', { items })).status, 400);
  assert.equal((await send('/api/crosscheck', { items: [item], model: 'nope' })).status, 400);
});
test('analysis still submits and resolves after sharing the token code', async () => {
  const { data } = await send('/api/analyze', { text: 'Draft', model: 'pangram-4' });
  assert.equal((await send('/api/analysis/' + data.token)).data.stage, 'STAGE_SUCCESS');
});
test('edit notes keep verbatim quotes, drop invented ones, and never send detector labels', async () => {
  const passages = [{ index: 4, text: 'The bakery opens early.', label: 'AI-Generated', ai_assistance_score: .9 }];
  const { status, data } = await send('/api/notes', { title: 'Draft', text: passages[0].text, passages });
  assert.equal(status, 200); assert.equal(data.dropped, 1); assert.deepEqual(data.passages['4'].map(n => n.title), ['Real quote']);
  const { body } = calls().findLast(c => c.host === 'api.anthropic.com');
  assert.equal(body.output_config.effort, 'high'); assert.deepEqual(body.thinking, { type: 'adaptive' });
  assert.doesNotMatch(JSON.stringify(body.messages), /AI-Generated|ai_assistance_score/);
});
test('edit note failures explain what to do', async () => {
  const draft = { text: 'Hello there.', passages: [{ index: 0, text: 'Hello there.' }] };
  assert.match((await send('/api/notes', { ...draft, title: 'rejected key' })).data.error, /ANTHROPIC_API_KEY/);
  for (const title of ['cut short', 'over the limit']) assert.match((await send('/api/notes', { ...draft, title })).data.error, /too long to review/);
  assert.equal((await send('/api/notes', { ...draft, passages: [] })).status, 400);
});
test('in the desktop app every address needs the private token, including the page itself', async () => {
  const app = spawn(process.execPath, ['--import', './tests/mock-upstream.mjs', '--input-type=module', '-e', "import { startServer } from './server.js'; console.log((await startServer({ port: 0, production: true, token: 'private' })).address().port);"], { env: { ...process.env, PANGRAM_API_KEY: 'test' }, stdio: ['ignore', 'pipe', 'inherit'] });
  try {
    const port = await new Promise((resolve, reject) => { app.stdout.once('data', data => resolve(Number(data))); app.once('exit', code => reject(new Error('Server exited: ' + code))); });
    const visit = async (token, method, path, body) => (await fetch(`http://127.0.0.1:${port}${path}`, { method, body, headers: { 'content-type': 'application/json', ...(token && { 'x-trace-token': token }) } })).status;
    const addresses = [['GET', '/'], ['HEAD', '/'], ['GET', '/index.html'], ['GET', '/missing'], ['GET', '/%E0%A4%A'], ['GET', '/api/status'], ['GET', '/api/credits'], ['GET', '/api/analysis/x'], ['GET', '/api/crosscheck/x'], ['GET', '/api/missing'], ['OPTIONS', '/api/analyze'], ...['analyze', 'sources', 'crosscheck', 'notes'].flatMap(name => [['POST', '/api/' + name, '{"text":"x"}'], ['POST', '/api/' + name, '{']])];
    for (const token of ['', 'wrong', 'Private', 'private, private']) for (const address of addresses) assert.equal(await visit(token, ...address), 403, `${token} ${address}`);
    assert.notEqual(await visit('private', 'GET', '/'), 403); assert.equal(await visit('private', 'GET', '/api/status'), 200);
  } finally { app.kill(); }
});
test('unusable job IDs fail at once and over-long texts say which limit was met', async () => {
  const item = text => ({ items: [{ id: 'a', text }] });
  assert.deepEqual(await send('/api/analyze', { text: 'odd id' }), { status: 502, data: { error: 'Pangram did not return an analysis ID.' } });
  assert.deepEqual(await send('/api/crosscheck', item('odd id')), { status: 502, data: { error: 'Pangram did not return a job ID for the double-check.' } });
  for (const [path, body, message] of [['/api/analyze', { text: 'far too long' }, /too long for Pangram to check at once/], ['/api/crosscheck', item('far too long'), /too long to double-check/]]) { const { status, data } = await send(path, body); assert.equal(status, 413); assert.match(data.error, message); assert.doesNotMatch(data.error, /secret/); }
});
test('an odd title or a blank passage does not stop the rest of a draft from being reviewed', async () => {
  const { status, data } = await send('/api/notes', { title: { toString: 1 }, text: 'Hello there.\n\n', passages: [{ index: 3, text: 'Hello there.' }, { index: 4, text: '\n\n' }, null] });
  assert.equal(status, 200); assert.deepEqual(Object.keys(data.passages), ['3']);
  const sent = JSON.stringify(calls().findLast(c => c.host === 'api.anthropic.com').body.messages); assert.match(sent, /Untitled document/);
});
test('reviews the reader walked away from free their place', async () => {
  const draft = { title: 'never answers', text: 'Hi.', passages: [{ index: 0, text: 'Hi.' }] }, leave = new AbortController(), pause = () => new Promise(done => setTimeout(done, 20));
  const waiting = [1, 2].map(() => fetch(base + '/api/notes', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(draft), signal: leave.signal }).catch(e => e.name));
  for (let i = 0; i < 200 && calls().filter(c => JSON.stringify(c.body)?.includes('never answers')).length < 2; i++) await pause();
  assert.equal((await send('/api/notes', { ...draft, title: 'Draft' })).status, 429);
  leave.abort(); assert.deepEqual(await Promise.all(waiting), ['AbortError', 'AbortError']);
  let next; for (let i = 0; i < 200 && (next = await send('/api/notes', { ...draft, title: 'Draft' })).status === 429; i++) await pause();
  assert.equal(next.status, 200);
});
test('a passage Claude skipped is not reported as clean', () => {
  const checked = verifyNotes({ summary: '', passages: [{ index: 0, notes: [] }] }, [{ index: 0, text: 'A' }, { index: 1, text: 'B' }]);
  assert.deepEqual(checked.passages, { 0: [] });
});
test('a passage whose every note was dropped is not reported as clean either', () => {
  const note = { evidence: 'A', title: 'Title', body: 'Body.', priority: 'Low' };
  const checked = verifyNotes({ passages: [{ index: 0, notes: [{ ...note, evidence: 'not there' }] }, { index: 1, notes: [note, { ...note, title: {} }, { ...note, body: ['x'] }, { ...note, priority: undefined }] }] }, [{ index: 0, text: 'A' }, { index: 1, text: 'A' }]);
  assert.deepEqual(Object.keys(checked.passages), ['1']); assert.equal(checked.passages[1].length, 1); assert.equal(checked.dropped, 4);
});
test('missing Anthropic credentials say how to add them', () => {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('ANTHROPIC_')));
  const run = spawnSync(process.execPath, ['--import', './tests/mock-upstream.mjs', '--input-type=module', '-e', "import { reviewDraft } from './reviewer.js'; await reviewDraft({ title: 'Draft', text: 'Hi.', passages: [{ index: 0, text: 'Hi.' }] }).catch(e => console.log(e.status, e.message));"], { env: { ...env, HOME: dir, XDG_CONFIG_HOME: dir }, encoding: 'utf8' });
  assert.match(run.stdout, /^503 Edit notes need an Anthropic API key/);
});
