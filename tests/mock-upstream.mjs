// Preload for server tests: replaces Pangram and Anthropic so no request leaves the machine.
import { appendFileSync } from 'node:fs';
const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
let polls = 0;
function claude(body, signal) {
  const { passages, title } = JSON.parse(body.messages[0].content.split('\n\n').slice(1).join('\n\n'));
  if (title === 'rejected key') return json({ type: 'error', error: { type: 'authentication_error', message: 'invalid x-api-key' } }, 401);
  if (title === 'over the limit') return json({ type: 'error', error: { type: 'invalid_request_error', message: 'prompt is too long: 1200000 tokens > 1000000 maximum' } }, 400);
  if (title === 'never answers') return new Promise((_, reject) => signal.addEventListener('abort', () => reject(signal.reason)));
  const answer = JSON.stringify({ summary: 'Clear draft.', passages: [{ index: passages[0].index, notes: [
    { evidence: passages[0].text.slice(0, 12), title: 'Real quote', body: 'Keep.', priority: 'High' },
    { evidence: 'words that are not in the passage', title: 'Invented quote', body: 'Drop.', priority: 'High' },
  ] }] });
  const events = [
    { type: 'message_start', message: { id: 'msg_1', type: 'message', role: 'assistant', model: body.model, content: [], stop_reason: null, stop_sequence: null, usage: { input_tokens: 1, output_tokens: 1 } } },
    { type: 'content_block_start', index: 0, content_block: { type: 'thinking', thinking: '', signature: '' } }, { type: 'content_block_stop', index: 0 },
    { type: 'content_block_start', index: 1, content_block: { type: 'text', text: '' } },
    { type: 'content_block_delta', index: 1, delta: { type: 'text_delta', text: title === 'cut short' ? answer.slice(0, 40) : answer } }, { type: 'content_block_stop', index: 1 },
    { type: 'message_delta', delta: { stop_reason: title === 'cut short' ? 'max_tokens' : 'end_turn', stop_sequence: null }, usage: { output_tokens: 9 } }, { type: 'message_stop' },
  ];
  return new Response(events.map(e => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
}
// Every kind of bad day an upstream service can have, in a fixed rotation.
let turn = 0;
function hostile(url, body) {
  if (url.pathname === '/models') return turn++ % 9 ? json({ models: ['default', 'pangram-4'] }) : json({ models: 'none' });
  const bad = [() => json(null), () => json([]), () => json({}), () => json('text'), () => new Response('<html>502</html>', { status: 502 }), () => new Response('', { status: 200 }), () => json({ error: 'x' }, 429), () => json({ detail: 'secret upstream detail' }, 500), () => { throw new TypeError('fetch failed'); }, () => new Response('{"task_id":', { status: 200 }),
    () => json({ task_id: '\ud800', bulk_id: '\ud800' }), () => json({ task_id: { toString: 1 }, bulk_id: { toString: 1 } }), () => new Response(null, { status: 304 }), () => json({ status: 'running', succeeded: '1', failed: { valueOf: 1, toString: 1 }, total_items: [] }), () => json({ status: ['succeeded'], plagiarism_detected: false, plagiarized_content: [null, 'x', { source_url: 5 }] })];
  const good = () => url.host === 'api.anthropic.com' ? claude(body) : json({ task_id: 'task-1', bulk_id: 'blk 1', status: 'succeeded', items: turn % 2 ? [null, 5, { id: 'a' }] : 'none', stage: 'STAGE_SUCCESS', plagiarism_detected: true, plagiarized_content: [] });
  return ++turn % 2 ? good() : bad[(turn / 2) % bad.length]();
}
globalThis.fetch = async (input, init = {}) => {
  const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url), body = init.body ? JSON.parse(init.body) : null;
  if (process.env.MOCK_LOG) appendFileSync(process.env.MOCK_LOG, JSON.stringify({ host: url.host, path: url.pathname, body }) + '\n');
  if (process.env.MOCK_HOSTILE) return hostile(url, body);
  if (url.host === 'api.anthropic.com') return claude(body, init.signal);
  // A draft can ask for one particular bad answer.
  const wish = body?.text ?? body?.items?.[0].text;
  if (wish === 'far too long') return json({ detail: 'secret upstream detail' }, 413);
  if (wish === 'odd id') return json({ task_id: { toString: 1 }, bulk_id: '\ud800' });
  if (url.pathname === '/models') return json({ models: ['default', 'pangram-4'] });
  if (url.pathname === '/task') return json({ task_id: 'task-1' });
  if (url.pathname === '/task/task-1') return json({ stage: 'STAGE_SUCCESS', text: 'x', windows: [] });
  if (url.pathname === '/bulk') return json({ bulk_id: 'blk 1', status: 'queued', total_items: body.items.length }, 202);
  if (url.pathname === '/bulk/blk%201') return json(polls++ ? { status: 'partial', total_items: 2, succeeded: 1, failed: 1 } : { status: 'running', total_items: 2, succeeded: 1, failed: 0 });
  if (url.pathname === '/bulk/blk%201/results') return json({ items: [{ index: 0, id: '0:alone', task_id: 'secret', result: { windows: [{ text: 'x', label: 'Human Written', ai_assistance_score: .1 }] } }], failed_items: [{ id: '0:half1' }] });
  throw new Error('Unexpected upstream request: ' + url);
};
