import express from 'express';
import { readFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';

try { for (const line of readFileSync('.env', 'utf8').split(/\r?\n/)) { const m = line.match(/^([A-Z_]+)=(.*)$/); if (m && !process.env[m[1]]) process.env[m[1]] = m[2].trim(); } } catch {}
const app = express();
const base = 'https://text.external-api.pangram.com';
const tasks = new Map();
let active = 0;
app.disable('x-powered-by');
app.use(express.json({ limit: '300kb' }));
app.use('/api', (req,res,next) => {
  res.set('Cache-Control','no-store');
  if (req.method === 'POST' && req.headers.origin && req.headers.origin !== `${req.protocol}://${req.headers.host}`) return res.status(403).json({error:'Request origin is not allowed.'});
  next();
});
async function pangram(path, options = {}, origin = base) {
  if (!process.env.PANGRAM_API_KEY) throw Object.assign(new Error('Add your Pangram API key to the server .env file.'), {status:503});
  const response = await fetch(origin + path, { ...options, headers: { 'x-api-key':process.env.PANGRAM_API_KEY, 'Content-Type':'application/json', ...options.headers }, signal:AbortSignal.timeout(45000) });
  const data = await response.json().catch(()=>({}));
  if (!response.ok) {
    const messages = {401:'Pangram rejected the API key. Check your server configuration.',402:'Your Pangram account needs more credits.',403:'This model or task is not available to your Pangram account.',429:'Pangram is receiving too many requests. Wait a moment and try again.',422:'Pangram could not analyze this text. Try a longer passage of prose.'};
    throw Object.assign(new Error(messages[response.status] || 'Pangram could not complete this request. Please try again.'),{status:response.status});
  }
  return data;
}
app.get('/api/status', async(req,res)=>{try {const data=await pangram('/models');res.json({connected:true,models:data.models || ['default']});} catch(e){res.status(e.status||502).json({connected:false,error:e.message});}});
app.get('/api/credits', async(req,res)=>{
  try {
    const [balanceRead, usageRead] = await Promise.allSettled([pangram('/balance'), pangram('/usage')]);
    if (balanceRead.status !== 'fulfilled') throw balanceRead.reason;
    const data = balanceRead.value;
    const fields = ['purchased_balance_usd', 'subscription_included_balance_usd', 'available_balance_usd'];
    if (fields.some(field => typeof data[field] !== 'string' || !data[field].trim() || !Number.isFinite(Number(data[field])))) throw new Error('Pangram returned an invalid credit balance.');
    let usage = null, usageError = null;
    try {
      if (usageRead.status !== 'fulfilled') throw usageRead.reason;
      const data = usageRead.value;
      if (typeof data.total_cost_usd !== 'string' || !data.total_cost_usd.trim() || !Number.isFinite(Number(data.total_cost_usd)) || !Number.isInteger(data.total_requests) || typeof data.month !== 'string') throw new Error('Pangram returned invalid usage data.');
      usage = {month:data.month,total_requests:data.total_requests,total_cost_usd:data.total_cost_usd};
    } catch(e) { usageError = e.message; }
    res.json({...Object.fromEntries(fields.map(field => [field, data[field]])),usage,usageError});
  } catch(e) { res.status(e.status || 502).json({error:e.message}); }
});
app.post('/api/analyze', async(req,res)=>{
  const text=req.body?.text;
  if(typeof text!=='string' || text.trim().split(/\s+/).length<50) return res.status(400).json({error:'Please enter at least 50 words for a useful analysis.'});
  if(text.length>100000) return res.status(400).json({error:'Please keep each analysis under 100,000 characters.'});
  if(active>=3) return res.status(429).json({error:'Three analyses are already running. Please try again shortly.'});
  active++;
  try {
    const model = req.body.model || 'default';
    if (typeof model !== 'string' || model.length > 80) throw Object.assign(new Error('Choose an available detection model.'), {status:400});
    if (model !== 'default') {
      const available = await pangram('/models');
      if (!Array.isArray(available.models) || !available.models.includes(model)) throw Object.assign(new Error('This detection model is not available to your API key.'), {status:400});
    }
    const data=await pangram('/task',{method:'POST',body:JSON.stringify({text,model,public_dashboard_link:false})});
    if(!data.task_id) throw new Error('Pangram did not return an analysis ID.');
    const token=randomBytes(24).toString('hex');tasks.set(token,{id:data.task_id,created:Date.now()});res.json({token});
  }catch(e){res.status(e.status||502).json({error:e.name==='TimeoutError'?'Pangram took too long to respond. Please retry.':e.message});}finally{active--;}
});
app.post('/api/sources', async(req,res)=>{
  const text=req.body?.text;
  if(typeof text !== 'string' || text.trim().split(/\s+/).length < 50 || text.length > 100000) return res.status(400).json({error:'Enter 50 words or more, up to 100,000 characters.'});
  if(active >= 3) return res.status(429).json({error:'Too many requests are running. Try again shortly.'});
  active++;
  try {
    const data=await pangram('/',{method:'POST',body:JSON.stringify({text})},'https://plagiarism.api.pangram.com');
    if(typeof data.plagiarism_detected !== 'boolean' || !Array.isArray(data.plagiarized_content)) throw new Error('Pangram returned an incomplete source check.');
    res.json(data);
  } catch(e) { res.status(e.status || 502).json({error:e.name === 'TimeoutError' ? 'Source checking timed out. Please try again later.' : e.message}); }
  finally {active--;}
});
app.get('/api/analysis/:token',async(req,res)=>{
  const task=tasks.get(req.params.token);
  if(!task || Date.now()-task.created>3600000) return res.status(404).json({error:'This analysis session expired. Please run a new analysis.'});
  try {const data=await pangram('/task/'+encodeURIComponent(task.id));res.json(data);}catch(e){res.status(e.status||502).json({error:e.message});}
});
setInterval(()=>{for(const [token,task]of tasks)if(Date.now()-task.created>3600000)tasks.delete(token);},600000).unref();
app.use('/api', (req,res)=>res.status(404).json({error:'Unknown API endpoint. Restart the local server if you recently updated Trace.'}));
app.use((err,req,res,next)=>res.status(400).json({error:'The request is too large or contains invalid JSON.'}));
if(process.argv.includes('--production')) app.use(express.static('dist'));
else {const {createServer}=await import('vite'); const vite=await createServer({server:{middlewareMode:true},appType:'spa'});app.use(vite.middlewares);}
app.listen(Number(process.env.PORT)||3000,'127.0.0.1',()=>console.log('Trace is ready at http://localhost:'+(process.env.PORT||3000)));
