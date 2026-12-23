import express from 'express';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fail, reviewDraft } from './reviewer.js';

// Values already in the environment win. A missing file is fine: the app explains which key it needs.
export function loadEnv(file) {
  try { for (const line of readFileSync(file, 'utf8').split(/\r?\n/)) { const m = line.match(/^([A-Z_]+)=(.*)$/); if (m && m[2].trim() && !process.env[m[1]]) process.env[m[1]] = m[2].trim(); } } catch {}
}
const here = fileURLToPath(new URL('.', import.meta.url));
let accessToken = '';
const app = express();
const base = 'https://text.external-api.pangram.com';
const tasks = new Map();
let active = 0;
app.disable('x-powered-by');
// The desktop app sets a private token, so other programs on this computer cannot spend credits through it.
app.use((req, res, next) => !accessToken || req.headers['x-trace-token'] === accessToken ? next() : res.status(403).json({ error: 'This address belongs to the Trace app.' }));
app.use(express.json({ limit: '50mb' }));
app.use('/api', (req,res,next) => {
  res.set('Cache-Control','no-store');
  if (req.method === 'POST' && req.headers.origin && req.headers.origin !== `${req.protocol}://${req.headers.host}`) return res.status(403).json({error:'Request origin is not allowed.'});
  next();
});
const missingKey = 'Add your Pangram API key to start checking text.';
// Messages written for the reader come from fail() and carry a status. Anything else is a fault in Trace, and its wording would only confuse.
function sendError(res, e) {
  if (!e.status) console.error(e);
  res.status(e.status || 500).json({ error: e.status ? e.message : 'Something went wrong inside Trace. Please try again.' });
}
async function pangram(path, options = {}, origin = base) {
  if (!process.env.PANGRAM_API_KEY) throw fail(missingKey, 503);
  let response;
  try { response = await fetch(origin + path, { ...options, headers: { 'x-api-key':process.env.PANGRAM_API_KEY, 'Content-Type':'application/json', ...options.headers }, signal:AbortSignal.timeout(45000) }); }
  catch (e) { throw fail(e.name === 'TimeoutError' ? 'Pangram took too long to respond. Please try again.' : 'Could not reach Pangram. Check your internet connection and try again.'); }
  const parsed = await response.json().catch(() => null);
  // Callers read fields straight from this, so anything that is not an object counts as an empty answer.
  const data = parsed && typeof parsed === 'object' ? parsed : {};
  if (!response.ok) {
    const messages = {401:'Pangram rejected this API key. Check that you copied all of it.',402:'Your Pangram account needs more credits.',403:'This model or task is not available to your Pangram account.',429:'Pangram is receiving too many requests. Wait a moment and try again.',413:path==='/bulk' ? 'This draft is too long to double-check in one job.' : 'This text is too long for Pangram to check at once. Try a shorter section.',422:'Pangram could not analyze this text (it may be too short or too long for the API).'};
    // Statuses below 400, such as 304, would reach the page without the message.
    throw fail(messages[response.status] || 'Pangram could not complete this request. Please try again.', response.status < 400 ? 502 : response.status);
  }
  return data;
}
app.get('/api/status', async(req,res)=>{try {const data=await pangram('/models');res.json({connected:true,models:Array.isArray(data.models) ? data.models : ['default']});} catch(e){res.status(e.status||502).json({connected:false,error:e.message});}});
app.get('/api/credits', async(req,res)=>{
  try {
    const [balanceRead, usageRead] = await Promise.allSettled([pangram('/balance'), pangram('/usage')]);
    if (balanceRead.status !== 'fulfilled') throw balanceRead.reason;
    const data = balanceRead.value;
    const fields = ['purchased_balance_usd', 'subscription_included_balance_usd', 'available_balance_usd'];
    if (fields.some(field => typeof data[field] !== 'string' || !data[field].trim() || !Number.isFinite(Number(data[field])))) throw fail('Pangram returned an invalid credit balance.');
    let usage = null, usageError = null;
    try {
      if (usageRead.status !== 'fulfilled') throw usageRead.reason;
      const data = usageRead.value;
      if (typeof data.total_cost_usd !== 'string' || !data.total_cost_usd.trim() || !Number.isFinite(Number(data.total_cost_usd)) || !Number.isInteger(data.total_requests) || typeof data.month !== 'string') throw new Error('Pangram returned invalid usage data.');
      usage = {month:data.month,total_requests:data.total_requests,total_cost_usd:data.total_cost_usd};
    } catch(e) { usageError = e.message; }
    res.json({...Object.fromEntries(fields.map(field => [field, data[field]])),usage,usageError});
  } catch(e) { sendError(res, e); }
});
async function checkedModel(model = 'default') {
  if (typeof model !== 'string' || model.length > 80) throw fail('Choose an available detection model.', 400);
  if (model !== 'default') {
    const available = await pangram('/models');
    if (!Array.isArray(available.models) || !available.models.includes(model)) throw fail('This detection model is not available to your API key.', 400);
  }
  return model;
}
// Checked here, so an ID that cannot be looked up fails at once instead of on every poll.
function issueToken(value, type, missing) {
  const id = ['string', 'number'].includes(typeof value) ? String(value) : '';
  if (!id.trim() || !id.isWellFormed()) throw fail(missing);
  const token = randomBytes(24).toString('hex'); tasks.set(token, {id:encodeURIComponent(id), type, created:Date.now()}); return token;
}
function findTask(token, type) { const task = tasks.get(token); return task && task.type === type && Date.now() - task.created <= 3600000 ? task : null; }
app.post('/api/analyze', async(req,res)=>{
  const text=req.body?.text;
  if(typeof text!=='string' || !text.trim()) return res.status(400).json({error:'Enter some text to analyze.'});
  if(active>=3) return res.status(429).json({error:'Three analyses are already running. Please try again shortly.'});
  active++;
  try {
    const model = await checkedModel(req.body.model || undefined);
    const data=await pangram('/task',{method:'POST',body:JSON.stringify({text,model,public_dashboard_link:false})});
    res.json({token:issueToken(data.task_id,'analysis','Pangram did not return an analysis ID.')});
  }catch(e){sendError(res,e);}finally{active--;}
});
app.post('/api/sources', async(req,res)=>{
  const text=req.body?.text;
  if(typeof text !== 'string' || !text.trim()) return res.status(400).json({error:'Enter some text to check.'});
  if(active >= 3) return res.status(429).json({error:'Too many requests are running. Try again shortly.'});
  active++;
  try {
    const data=await pangram('/',{method:'POST',body:JSON.stringify({text})},'https://plagiarism.api.pangram.com');
    if(typeof data.plagiarism_detected !== 'boolean' || !Array.isArray(data.plagiarized_content)) throw fail('Pangram returned an incomplete source check.');
    res.json({...data,plagiarized_content:data.plagiarized_content.filter(match=>match && typeof match==='object')});
  } catch(e) { sendError(res, e); }
  finally {active--;}
});
app.get('/api/analysis/:token',async(req,res)=>{
  const task=findTask(req.params.token,'analysis');
  if(!task) return res.status(404).json({error:'This analysis session expired. Please run a new analysis.'});
  try {const data=await pangram('/task/'+task.id);res.json(data);}catch(e){sendError(res,e);}
});
// Double-check: re-read selected passages separately as one Pangram bulk job.
app.post('/api/crosscheck', async(req,res)=>{
  const items=req.body?.items;
  const valid=Array.isArray(items) && items.length>0 && items.length<=1000 && items.every(item=>typeof item?.id==='string' && item.id.length<=40 && typeof item.text==='string' && item.text.trim()) && new Set(items.map(item=>item.id)).size===items.length;
  if(!valid) return res.status(400).json({error:'There are no passages to double-check.'});
  if(active>=3) return res.status(429).json({error:'Too many requests are running. Try again shortly.'});
  active++;
  try {
    const model=await checkedModel(req.body.model || undefined);
    const data=await pangram('/bulk',{method:'POST',body:JSON.stringify({items:items.map(({id,text})=>({id,text})),model})});
    res.json({token:issueToken(data.bulk_id,'crosscheck','Pangram did not return a job ID for the double-check.')});
  } catch(e) { sendError(res, e); }
  finally { active--; }
});
app.get('/api/crosscheck/:token', async(req,res)=>{
  const task=findTask(req.params.token,'crosscheck');
  if(!task) return res.status(404).json({error:'This double-check expired. Please run it again.'});
  const path='/bulk/'+task.id, count=value=>Number.isInteger(value) && value>0 ? value : 0;
  try {
    const job=await pangram(path);
    if(!['succeeded','failed','partial'].includes(job.status)) return res.json({done:false,completed:count(job.succeeded)+count(job.failed),total:count(job.total_items)});
    const data=await pangram(path+'/results?offset=0&limit=1000');
    if(!Array.isArray(data.items)) throw fail('Pangram returned an incomplete double-check.');
    res.json({done:true,items:data.items.filter(item=>item && typeof item==='object').map(({id,result})=>({id,result}))});
  } catch(e) { sendError(res, e); }
});
// Edit notes: the only route that sends text to Anthropic, and only when the user asks for it.
let reviewing=0;
app.post('/api/notes', async(req,res)=>{
  const {title,text}=req.body||{};
  // A passage of blank lines has nothing to review, and must not stop the others from being reviewed.
  const passages=(Array.isArray(req.body?.passages) ? req.body.passages : []).filter(p=>Number.isInteger(p?.index) && typeof p.text==='string' && p.text.trim());
  if(typeof text!=='string' || !text.trim() || !passages.length) return res.status(400).json({error:'There are no passages to review.'});
  if(reviewing>=2) return res.status(429).json({error:'Two reviews are already running. Try again when one finishes.'});
  reviewing++;
  const control=new AbortController();
  res.on('close',()=>{if(!res.writableEnded)control.abort();});
  try { res.json(await reviewDraft({title:typeof title==='string' && title.trim() ? title.slice(0,100) : 'Untitled document',text,passages},control.signal)); }
  catch(e) { if(!control.signal.aborted) sendError(res, e); }
  finally { reviewing--; }
});
setInterval(()=>{for(const [token,task]of tasks)if(Date.now()-task.created>3600000)tasks.delete(token);},600000).unref();
app.use('/api', (req,res)=>res.status(404).json({error:'Unknown API endpoint. Restart the local server if you recently updated Trace.'}));
export async function startServer({ port, production = false, token = '' }) {
  accessToken = token;
  if (production) app.use(express.static(join(here, 'dist')));
  else { const { createServer } = await import('vite'); const vite = await createServer({ root: here, server: { middlewareMode: true }, appType: 'spa' }); app.use(vite.middlewares); }
  // Error handling must come after every route, including the page itself.
  app.use((err, req, res, next) => sendError(res, err.type === 'entity.too.large' ? fail('This text is too large for Trace to read. Try a shorter section.', 413)
    : err.status >= 400 && err.status < 500 ? fail('Trace could not read this request. Please try again.', 400) : new Error('Unexpected server error', { cause: err })));
  return new Promise((done, fail) => { const server = app.listen(port, '127.0.0.1', error => error ? fail(error) : done(server)); });
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  loadEnv('.env');
  const port = Number(process.env.PORT) || 3000;
  await startServer({ port, production: process.argv.includes('--production') });
  console.log('Trace is ready at http://localhost:' + port);
}
