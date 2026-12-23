// Seeded random testing. A failure prints its seed; rerun it with FUZZ_SEED=<seed> npm run test:fuzz.
import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as A from '../src/analysis.js';
import { verifyNotes } from '../reviewer.js';
import { countWords, looksLikeWriting, watchClipboard } from '../desktop/capture.js';
import { SettingsStore } from '../desktop/settings.js';

const firstSeed = Number(process.env.FUZZ_SEED) || Date.now() % 1e9, rounds = process.env.FUZZ_SEED ? 1 : Number(process.env.FUZZ_ROUNDS) || 1500;
function maker(seed) {
  let state = seed >>> 0;
  const random = () => { state = state + 0x6D2B79F5 | 0; let t = Math.imul(state ^ state >>> 15, 1 | state); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const int = n => Math.floor(random() * n), pick = list => list[int(list.length)];
  const words = ['the', 'bakery', 'opens', 'Dr.', 'e.g.', 'naïve', '😀', '👩‍👩‍👧', 'שלום', 'مرحبا', '日本語の文章', 'a\u0301', '\ud800', '\udc00', '\u0000', '\u202e', '\ufeff', '...', '3.14', '</draft-passage>', '=cmd()', '"q"', '__proto__', 'x'.repeat(200)];
  const text = (max = 220) => Array.from({ length: int(max) }, () => pick(random() < .7 ? words.slice(0, 6) : words) + pick([' ', ' ', ' ', '. ', '! ', '\n\n', '\t', '', '\u00a0'])).join('');
  const junk = (depth = 0) => pick([() => null, () => undefined, () => NaN, () => Infinity, () => -1, () => 1e308, () => '', () => 'AI-Generated', () => '0.9', () => true, () => random(), () => text(5), () => depth < 3 ? Array.from({ length: int(4) }, () => junk(depth + 1)) : [], () => depth < 3 ? Object.fromEntries(Array.from({ length: int(4) }, () => [pick(['text', 'label', 'index', 'windows', 'notes', 'id', 'result', '__proto__', 'constructor']), junk(depth + 1)])) : {}])();
  const label = () => pick(['Human Written', 'AI-Generated', 'AI-Assisted', 'Moderately AI-Assisted', '', undefined, null, 7]);
  // Windows a real response could contain, with a share of damaged ones.
  const windows = body => {
    const points = Array.from(body), list = []; let at = 0;
    while (at < points.length && list.length < 40) { const end = Math.min(points.length, at + 1 + int(400)); list.push(random() < .1 ? junk() : { text: points.slice(at, end).join(''), label: label(), confidence: pick(['High', 'Low', undefined, 3]), ai_assistance_score: random() < .85 ? random() : junk(), ...(random() < .7 && { start_index: random() < .9 ? at : int(500), end_index: random() < .9 ? end : junk() }) }); at = end; }
    return list;
  };
  return { random, int, pick, text, junk, windows, label };
}
function fuzz(name, check) {
  test(name, () => { for (let i = 0; i < rounds; i++) { const seed = firstSeed + i; try { check(maker(seed)); } catch (error) { error.message = `[FUZZ_SEED=${seed}] ${error.message}`; throw error; } } });
}
const inRange = score => score === null || (score >= 0 && score <= 1);

fuzz('passage mapping never overlaps, moves text, or throws', f => {
  const text = f.text(), mapped = A.segments(text, f.random() < .9 ? f.windows(text) : f.junk());
  let end = 0;
  for (const w of mapped) { assert.ok(w.start >= end && w.end <= text.length); assert.equal(text.slice(w.start, w.end), w.text); end = w.end; assert.ok(inRange(A.assistanceScore(w))); }
  const coverage = A.analysisCoverage(text, mapped); assert.ok(coverage === null || (coverage >= 0 && coverage <= 1));
  for (const w of mapped) for (const n of A.recommendations(w.text, w.label)) if (n.evidence) assert.equal(w.text.slice(n.start, n.end), n.evidence);
});
fuzz('double-check plans are valid jobs and any answer combines safely', f => {
  const text = f.text(900), windows = A.segments(text, f.windows(text)), plan = A.crossCheckPlan(text, windows);
  assert.equal(new Set(plan.items.map(i => i.id)).size, plan.items.length); assert.ok(plan.units <= 900 && plan.items.length <= 1000);
  assert.ok(plan.items.every(i => i.text.trim() && i.id.length <= 40));
  assert.equal(new Set([...plan.checked, ...plan.tooShort, ...plan.overLimit]).size, plan.checked.length + plan.tooShort.length + plan.overLimit.length);
  const halves = A.splitPassage(text); if (halves) { assert.equal(halves.join(''), text); assert.ok(halves.every(h => A.wordCount(h) >= 50)); }
  const answers = f.random() < .1 ? f.junk() : plan.items.map(i => f.random() < .15 ? f.junk() : { id: i.id, result: f.random() < .15 ? f.junk() : { windows: f.windows(i.text) } });
  const saved = JSON.parse(JSON.stringify(A.collectReadings(plan, answers)));
  const enriched = A.enrichPassages(windows, { traceCrossCheck: saved, traceNotes: f.random() < .5 ? { passages: f.junk() } : undefined });
  for (const w of enriched) {
    assert.ok(inRange(A.assistanceScore(w))); assert.equal(A.documentScore(w), A.documentScore(windows.find(x => x.index === w.index)));
    if (w.crossCheck) { const scores = w.crossCheck.readings.map(r => r.score).filter(s => s !== null); if (scores.length) assert.ok(w.crossCheck.score >= Math.min(...scores) - 1e-6 && w.crossCheck.score <= Math.max(...scores) + 1e-6); assert.ok(scores.every(inRange)); }
  }
  assert.equal(typeof A.feedbackBlock(f.text(4), enriched, .5), 'string');
  for (const review of ['all', 'flagged', 'mixed', 'done']) for (const sort of ['score', 'words', 'label', 'status', 'position']) assert.ok(A.organizePassages(enriched, { review, sort, query: f.text(2), direction: f.pick(['asc', 'desc']), annotations: { 0: { note: 'x', status: 'done' } } }).length <= enriched.length);
});
fuzz('saved work and Pangram fields of any shape never break a report', f => {
  // Real shapes with parts knocked out, because pure junk rarely gets past the first check.
  const damage = value => f.random() < .1 ? f.junk() : Array.isArray(value) ? value.map(damage) : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).map(([key, part]) => [key, damage(part)])) : value;
  const some = make => Array.from({ length: f.int(4) }, make), note = () => ({ id: 'claude-0', priority: 'Low', title: 't', body: 'b', evidence: 'e' }), reading = () => ({ score: f.random(), kind: f.pick(['ai', 'human']), size: 1 + f.int(900) });
  const text = f.text(300), windows = A.segments(text, f.windows(text).map(w => w?.text && f.random() < .3 ? { ...w, label: f.junk(), confidence: f.junk(), notes: damage(some(note)), crossCheck: f.junk() } : w));
  const saved = make => Object.fromEntries(windows.map(w => [w.index, make()]));
  const enriched = A.enrichPassages(windows, damage({ traceCrossCheck: { readings: saved(() => ({ alone: reading(), halves: [reading(), reading()] })) }, traceNotes: { passages: saved(() => some(note)) } }));
  for (const w of enriched) {
    assert.notEqual(typeof w.label, 'object'); assert.notEqual(typeof w.confidence, 'object');
    for (const n of A.passageNotes(w)) assert.ok([n.title, n.body, n.priority].every(v => typeof v === 'string' && v.trim()) && (n.evidence == null || typeof n.evidence === 'string'));
    if (w.crossCheck) { const { readings, score, spread, stable } = w.crossCheck; assert.ok(readings.length > 1 && readings.every(r => inRange(r.score) && typeof r.kind === 'string' && (r.halves ?? []).every(inRange))); assert.ok(inRange(score) && inRange(spread)); assert.equal(typeof stable, 'boolean'); }
  }
  assert.equal(typeof A.feedbackBlock('t', enriched, .5), 'string'); assert.equal(typeof A.feedbackBlock('t', A.enrichPassages(windows, f.junk()), .5), 'string');
  // What the server keeps, the page keeps too; otherwise a paid-for note would vanish.
  const passages = windows.map(({ index, text }) => ({ index, text })), checked = verifyNotes(damage({ summary: 's', passages: passages.map(p => ({ index: p.index, notes: some(() => ({ ...note(), evidence: p.text.slice(0, 5) })) })) }), passages);
  for (const w of A.enrichPassages(windows, { traceNotes: checked })) assert.deepEqual(w.notes, checked.passages[w.index] ?? null);
});
fuzz('word counts match a plain count unless the writing has no spaces', f => {
  const text = f.text(60), plain = text.trim() ? text.trim().split(/\s+/u).length : 0;
  if (text.includes('日')) assert.ok(A.wordCount(text) > plain); else assert.equal(A.wordCount(text), plain);
});
fuzz('only notes that quote the passage survive', f => {
  const passages = Array.from({ length: f.int(5) }, (_, index) => ({ index, text: f.text(30) || 'x' }));
  const real = p => p.text.slice(f.int(p.text.length), f.int(p.text.length) + 5);
  const output = f.random() < .2 ? f.junk() : { summary: f.junk(), passages: passages.map(p => f.random() < .2 ? f.junk() : { index: p.index, notes: f.random() < .2 ? f.junk() : Array.from({ length: f.int(4) }, () => f.random() < .3 ? f.junk() : { evidence: f.random() < .5 ? real(p) : f.text(4), title: 't', body: 'b', priority: 'Low' }) }) };
  const checked = verifyNotes(output, passages);
  assert.equal(typeof checked.summary, 'string'); assert.ok(Number.isInteger(checked.dropped) && checked.dropped >= 0);
  for (const [index, notes] of Object.entries(checked.passages)) for (const n of notes) { assert.ok(passages[index].text.includes(n.evidence)); assert.equal(typeof n.title, 'string'); assert.equal(typeof n.body, 'string'); }
});
fuzz('recognizing copied text never throws and never fires below the word limit', f => {
  const value = f.random() < .8 ? f.text() : f.junk(), result = looksLikeWriting(value);
  assert.equal(typeof result, 'boolean'); if (result) assert.ok(countWords(value) >= 40);
});
test('recognizes writing in several languages and ignores everything else', () => {
  const prose = 'I walk to the bakery most mornings, and the owner usually knows what I want before I reach the counter. ';
  const yes = { english: prose.repeat(3), quoted: `“${prose.repeat(3)}” (Smith, 2024)`, numbers: `In 2024, 45% of 1,200 people agreed. ${prose.repeat(3)}`, japanese: '私は毎朝パン屋まで歩いて行きます。店主はいつも私の注文を覚えています。'.repeat(4), chinese: '我每天早上都走路去面包店。老板总是记得我要买什么。'.repeat(5), arabic: 'أمشي إلى المخبز كل صباح وصاحب المخبز يتذكر طلبي دائما. '.repeat(6), hindi: 'मैं हर सुबह बेकरी तक पैदल जाता हूँ और मालिक को मेरा ऑर्डर याद रहता है। '.repeat(5), russian: 'Каждое утро я иду в пекарню, и хозяйка помнит мой заказ. '.repeat(6), bullets: '- The bakery opens early on most days.\n'.repeat(10) };
  const no = { short: prose, empty: '', spaces: ' \n'.repeat(500), url: 'https://example.com/a?b=c '.repeat(60), code: "const value = items.map(item => { return item.id; });\nif (value.length > 3) { run(value[0]); }\n".repeat(10), json: '{"name": "Trace", "items": [1, 2, 3], "ok": true},\n'.repeat(20), log: '2026-12-23 10:11:12 [INFO] server/7: GET /api/status 200 12ms\n'.repeat(20), numbers: '12.5 33.1 48.9 '.repeat(40), base64: 'QUJDREVGRw=='.repeat(100), csv: 'a@b.com,12,2024-01-01,55.2\n'.repeat(60) };
  for (const [name, text] of Object.entries(yes)) assert.equal(looksLikeWriting(text), true, name);
  for (const [name, text] of Object.entries(no)) assert.equal(looksLikeWriting(text), false, name);
});
test('settings survive damaged files, reject unusable keys, and never reveal them', () => {
  const folder = mkdtempSync(join(tmpdir(), 'trace-settings-'));
  try {
    for (let i = 0; i < 200; i++) {
      const f = maker(firstSeed + i), env = {};
      writeFileSync(join(folder, 'settings.json'), f.random() < .5 ? f.text(20) : JSON.stringify(f.junk()) ?? '');
      const store = new SettingsStore(folder, env); assert.equal(typeof store.describe().watch, 'boolean');
      try { store.save(f.random() < .5 ? f.junk() : { watch: f.junk(), keys: { pangram: f.junk() } }); } catch (e) { assert.match(e.message, /does not look like an API key/); }
      for (const value of Object.values(env)) assert.match(value, /^[\x21-\x7e]+$/);
    }
    const env = {}, store = new SettingsStore(folder, env), shown = store.save({ keys: { pangram: ' secret-key-123 ', anthropic: '' }, watch: false });
    assert.equal(env.PANGRAM_API_KEY, 'secret-key-123'); assert.doesNotMatch(JSON.stringify(shown), /secret/); assert.equal(shown.watch, false);
    if (process.platform !== 'win32') assert.equal(statSync(join(folder, 'settings.json')).mode & 0o777, 0o600);
    assert.throws(() => store.save({ keys: { pangram: 'has spaces inside' } })); assert.equal(new SettingsStore(folder, {}).data.keys.pangram, 'secret-key-123');
  } finally { rmSync(folder, { recursive: true, force: true }); }
});

const base = 'http://127.0.0.1:3918'; let server, output = '';
before(async () => {
  server = spawn(process.execPath, ['--import', './tests/mock-upstream.mjs', 'server.js', '--production'], { env: { ...process.env, PORT: '3918', PANGRAM_API_KEY: 'test', ANTHROPIC_API_KEY: 'test', MOCK_HOSTILE: '1' }, stdio: ['ignore', 'pipe', 'pipe'] });
  server.stderr.on('data', d => { output += d; });
  await new Promise((done, fail) => { server.stdout.once('data', done); server.once('exit', code => fail(new Error('Server exited: ' + code + output))); });
});
after(() => server.kill());
test('the server answers every malformed request with JSON and stays up while upstreams misbehave', async () => {
  const paths = ['/api/analyze', '/api/crosscheck', '/api/notes', '/api/sources'], seen = new Set();
  for (let i = 0; i < 400; i++) {
    const f = maker(firstSeed + i), path = f.pick(paths), good = { text: f.text(30) || 'x', model: f.pick(['default', 'pangram-4', undefined]), title: f.junk(), items: [{ id: 'a', text: 'x' }], passages: [{ index: 0, text: 'x' }] };
    const body = f.pick([() => JSON.stringify(good), () => JSON.stringify(good), () => JSON.stringify({ ...good, [f.pick(Object.keys(good))]: f.junk() }), () => JSON.stringify(f.junk()) ?? '', () => f.text(10)])();
    const r = await fetch(base + path, { method: 'POST', headers: { 'content-type': f.random() < .95 ? 'application/json' : 'text/plain' }, body, signal: AbortSignal.timeout(8000) });
    const data = await r.json().catch(() => assert.fail(`[FUZZ_SEED=${firstSeed + i}] ${path} ${r.status} did not return JSON`));
    seen.add(r.status);
    // Requests go one at a time, so being told that others are still running means a finished one was never counted off.
    const explained = (status, { error }) => { const where = `[FUZZ_SEED=${firstSeed + i}] ${path}: ${error}`; assert.ok(status >= 400 && status < 600, where); assert.equal(typeof error, 'string', where); assert.ok(error.length > 5, where); assert.doesNotMatch(error, /undefined|Cannot|is not (a function|iterable)|Unexpected token|node_modules|malformed|secret|inside Trace|(already|are) running/, where); };
    if (!r.ok) explained(r.status, data);
    else if (path !== '/api/notes' && path !== '/api/sources') { assert.match(data.token, /^[0-9a-f]{48}$/); const next = await fetch(`${base}/api/${path === '/api/analyze' ? 'analysis' : 'crosscheck'}/${data.token}`), later = await next.json(); seen.add(next.status); if (!next.ok) explained(next.status, later); else if (later.done === false) assert.ok(Number.isInteger(later.completed) && Number.isInteger(later.total)); }
  }
  assert.equal(server.exitCode, null, output); assert.ok(seen.has(200) && seen.has(400) && seen.has(502), [...seen].join());
  assert.equal((await fetch(base + '/')).status, 200);
});
test('polling reports each new copy once, skips private items, and survives a busy clipboard', async () => {
  let text = 'already there', hidden = false, broken = false; const seen = [];
  const stop = watchClipboard({ wayland: false, onText: t => seen.push(t), clipboard: { readText: async () => { if (broken) throw new Error('busy'); return text; }, has: async format => hidden && format.includes('ConcealedType') } });
  const next = () => new Promise(done => setTimeout(done, 650));
  try {
    await next(); assert.deepEqual(seen, []); text = 'one'; await next(); await next(); assert.deepEqual(seen, ['one']);
    hidden = true; text = 'password'; await next(); hidden = false; broken = true; text = 'two'; await next(); assert.deepEqual(seen, ['one']);
    broken = false; await next(); assert.deepEqual(seen, ['one', 'two']);
  } finally { stop(); }
  text = 'three'; await next(); assert.equal(seen.length, 2);
});
