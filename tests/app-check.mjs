// Drives the real desktop app with real clipboard events and key presses inside a private, hidden desktop.
// Your own screen, clipboard, tray and accounts are never touched. Needs sway, wl-clipboard and wtype.
//   node tests/app-check.mjs                Sway
//   node tests/app-check.mjs --hyprland     a sandboxed Hyprland inside the hidden Sway (also needs hyprland, bubblewrap, python)
//   node tests/app-check.mjs --x11          X11, which also covers the clipboard polling used on Windows and macOS
//   TRACE_APP_BIN=<path> node tests/...     test a packaged build
//   HYPR_CONFIG=<file>                      use other Hyprland settings; leave out monitors, binds and autostart
import { _electron } from '@playwright/test';
import assert from 'node:assert/strict';
import { spawn, spawnSync, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const polling = process.argv.includes('--x11'), hyprland = process.argv.includes('--hyprland'), seed0 = Number(process.env.FUZZ_SEED) || Date.now() % 1e9, port = Number(process.env.TRACE_TEST_PORT) || (polling ? 47912 : hyprland ? 47913 : 47911);
let state = seed0; const random = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 4294967296, pick = list => list[Math.floor(random() * list.length)];
const wait = ms => new Promise(r => setTimeout(r, ms));
async function until(check, what, ms = 8000) { const end = Date.now() + ms; let last; while (Date.now() < end) { try { if (await check()) return; last = null; } catch (e) { last = e; } await wait(60); } throw new Error(`[FUZZ_SEED=${seed0}] Timed out: ${what}${last ? ' / ' + last.message : ''}`); }

const root = mkdtempSync(join(tmpdir(), 'trc-')), run = join(root, 'r'), profile = join(root, 'profile'); mkdirSync(run, { mode: 0o700 });
const clean = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(WAYLAND|HYPRLAND|DISPLAY$|SWAY|DBUS_|PANGRAM|ANTHROPIC|XDG_CURRENT|XDG_SESSION|NOTIFY_)/.test(k)));
const isolated = { ...clean, DBUS_SESSION_BUS_ADDRESS: 'disabled:' };
writeFileSync(join(root, 'sway.conf'), `xwayland ${polling ? 'force' : 'disable'}\noutput HEADLESS-1 resolution 1920x1080\nexec sh -c 'echo $DISPLAY > ${root}/display'\n`);
const sway = spawn('sway', ['-c', join(root, 'sway.conf')], { env: { ...isolated, XDG_RUNTIME_DIR: run, WLR_BACKENDS: 'headless', WLR_LIBINPUT_NO_DEVICES: '1', WLR_RENDERER: hyprland ? 'gles2' : 'pixman' }, stdio: 'ignore' });
let app, launched = 0; const helpers = [];
// Hyprland normally talks to the login session, so it runs in a sandbox that has neither that nor the screen, only a render device.
async function startHyprland(desk) {
  const own = join(root, 'h'), config = join(root, 'hypr.lua'), home = process.env.HOME; mkdirSync(own, { mode: 0o700 });
  writeFileSync(config, (process.env.HYPR_CONFIG ? readFileSync(process.env.HYPR_CONFIG, 'utf8') : `hl.config({ general = { gaps_in = 4, gaps_out = 8, layout = "dwindle" }, decoration = { rounding = 12, blur = { enabled = true } }, input = { follow_mouse = 1 }, misc = { disable_hyprland_logo = true }, ecosystem = { no_update_news = true, no_donation_nag = true } })\n`) + '\nhl.monitor({ output = "", mode = "preferred", position = "auto", scale = 1 })\n'); // Left to itself, Hyprland may double the scale, and the full window gets its narrow layout.
  helpers.push(spawn('python3', ['tests/hyprland-bridge.py', join(run, desk.WAYLAND_DISPLAY), join(run, 'bridge')], { stdio: 'ignore' })); await until(() => existsSync(join(run, 'bridge')), 'bridge');
  const devices = readdirSync('/dev/dri').filter(n => n.startsWith('renderD')).flatMap(n => ['--dev-bind', '/dev/dri/' + n, '/dev/dri/' + n]);
  helpers.push(spawn('bwrap', ['--ro-bind', '/', '/', '--dev', '/dev', ...devices, '--proc', '/proc', '--tmpfs', '/run', '--tmpfs', join(home, '.cache'), '--tmpfs', join(home, '.local/share'), '--bind', root, root, '--die-with-parent', 'Hyprland', '--config', config],
    { env: { ...isolated, XDG_RUNTIME_DIR: own, WAYLAND_DISPLAY: join(run, 'bridge'), XDG_CURRENT_DESKTOP: 'Hyprland', HYPRLAND_NO_SD_VARS: '1', HYPRLAND_NO_SD_NOTIFY: '1', HYPRLAND_NO_SD_TARGET: '1', HYPRLAND_NO_CRASHREPORTER: '1' }, stdio: 'ignore' }));
  delete desk.SWAYSOCK; Object.assign(desk, { XDG_RUNTIME_DIR: own, XDG_CURRENT_DESKTOP: 'Hyprland' });
  await until(() => { desk.HYPRLAND_INSTANCE_SIGNATURE = readdirSync(join(own, 'hypr'))[0]; desk.WAYLAND_DISPLAY = readdirSync(own).find(n => /^wayland-\d+$/.test(n)); return JSON.parse(execFileSync('hyprctl', ['monitors', '-j'], { env: desk, stdio: ['ignore', 'pipe', 'ignore'] })).length; }, 'Hyprland', 15000);
} const actions = [];
try {
  await until(() => existsSync(join(root, 'display')), 'headless desktop');
  const socket = readdirSync(run).find(n => /^wayland-\d+$/.test(n)), ipc = join(run, readdirSync(run).find(n => n.startsWith('sway-ipc')));
  const desk = { ...isolated, XDG_RUNTIME_DIR: run, WAYLAND_DISPLAY: socket, SWAYSOCK: ipc };
  if (hyprland) await startHyprland(desk);
  const appEnv = { ...desk, TRACE_APP_PORT: String(port), XDG_SESSION_TYPE: polling ? 'x11' : 'wayland' };
  if (polling) { appEnv.DISPLAY = readFileSync(join(root, 'display'), 'utf8').trim(); delete appEnv.WAYLAND_DISPLAY; assert.ok(appEnv.DISPLAY, 'XWayland display'); }
  const copy = (text, ...flags) => polling ? spawnSync('xclip', ['-selection', 'clipboard'], { env: appEnv, input: text, stdio: ['pipe', 'ignore', 'ignore'] }) : spawnSync('wl-copy', flags, { env: desk, input: text, stdio: ['pipe', 'ignore', 'ignore'] });
  // A real desktop always has a keyboard attached; without this one, focus would come and go with every simulated key.
  // Pressing one key first gives it a layout; Chromium crashes on a keyboard that has none.
  const keyboard = spawn('wtype', ['-k', 'Shift_L', '-s', '900000'], { env: desk, stdio: 'ignore' }); helpers.push(keyboard);
  // wtype's keys reach X11 apps scrambled, so the X11 run presses keys through the window instead.
  const press = async (...keys) => { if (!polling) return execFileSync('wtype', keys, { env: desk }); const page = app.windows()[0]; if (keys[0] === '-M') await page.keyboard.press('Control+V'); else if (keys[0] === '-k') await page.keyboard.press(keys[1]); else await page.keyboard.type(keys[0]); };
  // Every window as the desktop sees it.
  const tree = () => {
    if (hyprland) return JSON.parse(execFileSync('hyprctl', ['clients', '-j'], { env: desk })).filter(w => w.mapped).map(w => ({ name: w.title, pid: w.pid, id: w.class, type: w.floating ? 'floating_con' : 'con', focused: w.focusHistoryID === 0, workspace: String(w.workspace.name), rect: { width: w.size[0], height: w.size[1] } }));
    const all = []; const walk = (n, workspace) => { if (n.pid) all.push({ ...n, id: n.app_id ?? n.window_properties?.class, workspace }); [...n.nodes, ...n.floating_nodes].forEach(child => walk(child, n.type === 'workspace' ? n.name : workspace)); }; walk(JSON.parse(execFileSync('swaymsg', ['-t', 'get_tree', '-r'], { env: desk }))); return all;
  };
  const trace = () => tree().find(n => n.name === 'Trace'), others = () => tree().filter(n => n.name !== 'Trace').map(n => `${n.name} ${n.type} ${n.rect.width}x${n.rect.height}`).join();
  const workspace = name => hyprland ? execFileSync('hyprctl', ['dispatch', `hl.dsp.focus({ workspace = ${name} })`], { env: desk }) : execFileSync('swaymsg', ['workspace', String(name)], { env: desk });
  const closeTrace = () => hyprland ? execFileSync('hyprctl', ['dispatch', 'hl.dsp.window.close({ window = "title:^Trace$" })'], { env: desk }) : execFileSync('swaymsg', ['[title="^Trace$"] kill'], { env: desk });

  async function launch(...args) {
    const bin = process.env.TRACE_APP_BIN;
    app = await _electron.launch({ ...(bin && { executablePath: bin }), args: [...(bin ? [] : ['.']), `--user-data-dir=${profile}`, '--disable-gpu', ...args], env: appEnv });
    launched++;
    // Stand in for Pangram and Anthropic inside the app itself, so nothing can be sent or charged.
    await app.evaluate(() => {
      const json = data => new Response(JSON.stringify(data), { headers: { 'content-type': 'application/json' } }); globalThis.calls = [];
      let id = 0; const jobs = new Map();
      const result = text => ({ stage: 'STAGE_SUCCESS', text, version: '4.1', headline: 'AI Detected', prediction: 'Mostly AI-generated.', prediction_short: 'AI', fraction_ai: 1, fraction_ai_assisted: 0, fraction_human: 0, windows: [{ text, label: 'AI-Generated', confidence: 'High', ai_assistance_score: .93 }] });
      // Switches for bad days: a job that stays running, no credits, and two passages of which the second reads differently.
      globalThis.mock = {}; globalThis.fetch = async (input, init = {}) => {
        const url = new URL(input), path = url.pathname, body = init.body && JSON.parse(init.body); globalThis.calls.push({ path, body, key: init.headers?.['x-api-key'] });
        if (!/pangram\.com$/.test(url.host)) throw new TypeError('fetch failed');
        if (/^wrong/.test(init.headers?.['x-api-key'])) return new Response('{}', { status: 401 });
        if (path === '/models') return json({ models: ['default', 'pangram-4'] });
        if (path === '/balance') return json({ purchased_balance_usd: '5', subscription_included_balance_usd: '0', available_balance_usd: '5' });
        if (path === '/usage') return json({ month: '2026-12', total_requests: 1, total_cost_usd: '0.1' });
        if (path === '/task' && globalThis.mock.broke) return new Response('{}', { status: 402 });
        if (path === '/task') { jobs.set('t' + ++id, body.text); return json({ task_id: 't' + id }); }
        if (path.startsWith('/task/')) {
          if (globalThis.mock.hold) return json({ stage: 'STAGE_PENDING' });
          const text = jobs.get(path.slice(6)), data = result(text), half = Math.floor(text.length / 2);
          if (globalThis.mock.mixed) data.windows = [text.slice(0, half), text.slice(half)].map(part => ({ ...data.windows[0], text: part }));
          return json(data);
        }
        if (path === '/bulk') { jobs.set('b' + ++id, body.items); return json({ bulk_id: 'b' + id }); }
        if (path.endsWith('/results')) return json({ items: jobs.get(path.split('/')[2]).map(({ id, text }) => ({ id, result: globalThis.mock.mixed && id.startsWith('1:') ? { ...result(text), windows: [{ text, label: 'Human Written', confidence: 'High', ai_assistance_score: .02 }] } : result(text) })) });
        if (path.startsWith('/bulk/')) return json({ status: 'succeeded' });
        throw new TypeError('fetch failed');
      };
    });
    const page = await app.firstWindow(); page.setDefaultTimeout(8000);
    const track = () => { window.keyLog = []; for (const type of ['keydown', 'paste']) window.addEventListener(type, e => { window.keyLog.push(e.key || type + ':' + e.clipboardData?.getData('text/plain').slice(0, 12) + '/' + e.target.tagName); window.keyLog.splice(0, window.keyLog.length - 15); }, true); };
    await page.addInitScript(track); await page.evaluate(track);
    page.on('pageerror', e => errors.push(e.message)); page.on('crash', () => errors.push('window crashed'));
    await page.getByRole('heading', { level: 1 }).waitFor();
    return page;
  }
  const errors = [];
  let page;
  const visible = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isVisible());
  const hide = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].hide());
  // Wait for real keyboard focus, plus the quickest a person could react to seeing the popup.
  const focused = async what => { await until(() => page.evaluate(() => document.activeElement?.tagName === 'TEXTAREA'), what); if (!polling) await until(() => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFocused()), what); await wait(200); };
  const calls = path => app.evaluate((_, path) => globalThis.calls.filter(c => c.path === path), path);
  const prose = (n = 3, tag = '') => `${tag} I walk to the bakery most mornings, and the owner usually knows what I want before I reach the counter. `.repeat(n).trim();

  // --- Something to live next to: another app in a tile, which must keep all of its space throughout.
  helpers.push(spawn('node_modules/.bin/electron', ['tests/web-page.mjs', `--user-data-dir=${root}/web`, '--disable-gpu'], { env: appEnv, stdio: 'ignore' }));
  await until(() => tree().length === 1, 'the other app', 15000); await wait(600); const beside = others(); assert.match(beside, / con /);

  // --- First run: no key yet. The small window asks for it, keeps what was pasted, and checks that once the key works.
  page = await launch();
  await until(visible, 'opening the app shows it'); await page.getByRole('heading', { name: 'Connect Pangram' }).waitFor(); await wait(500);
  const opened = trace(); assert.equal(opened.type, 'floating_con'); assert.ok(opened.rect.width < 600, 'Trace opens small'); assert.equal(others(), beside, 'Opening Trace takes no space from other windows');
  assert.equal(opened.id, process.env.TRACE_APP_BIN ? 'io.github.davidrencse.trace' : opened.id, 'The window belongs to its launcher entry');
  const saveKey = async value => { await page.getByLabel(/Pangram API key/).fill(value); await page.getByRole('button', { name: /^Save key/ }).click(); };
  await saveKey('has spaces in it'); await page.getByRole('alert').filter({ hasText: /^That does not look like an API key/ }).waitFor();
  await saveKey('wrong-key-000'); await page.getByRole('alert').filter({ hasText: /^Pangram rejected this API key/ }).waitFor();
  await hide(); await wait(600); copy(prose(5, 'Refused.')); await until(visible, 'popup with a rejected key'); await focused('box ready with a rejected key'); await press('-M', 'ctrl', 'v', '-m', 'ctrl');
  await page.getByRole('heading', { name: 'Add your key to check this' }).waitFor(); assert.equal(await page.getByLabel('Text to analyze').inputValue(), prose(5, 'Refused.'), 'Pasted text is kept');
  await saveKey('test-key-12345'); await page.getByRole('heading', { name: 'AI Detected' }).waitFor(); assert.equal((await calls('/task')).at(-1).body.text, prose(5, 'Refused.'), 'Checked as soon as the key works');
  await page.evaluate(() => window.trace.expand()); await page.getByRole('navigation').getByRole('button', { name: 'Settings' }).click(); await saveKey('wrong-key-000'); await page.getByRole('alert').filter({ hasText: /^Pangram rejected this API key/ }).waitFor();
  await saveKey('test-key-12345'); await page.getByText('Key saved. Pangram accepted it.').waitFor(); await page.getByText('Pangram connected').waitFor(); await wait(300);
  assert.equal((await calls('/models')).at(-1).key, 'test-key-12345');
  assert.equal(await page.evaluate(() => document.body.innerHTML.includes('test-key-12345')), false, 'Saved keys are not shown');

  // --- The request itself: copy somewhere else, Trace appears, Ctrl+V, checked.
  await hide(); await wait(600); const checks = (await calls('/task')).length, rereads = (await calls('/bulk')).length;
  copy(prose(6, 'First.')); await until(visible, 'popup after copying writing');
  await page.getByRole('heading', { name: /You copied 1\d\d words/ }).waitFor();
  await focused('the box is ready for typing');
  assert.equal((await calls('/task')).length, checks, 'Copying alone sends nothing');
  const size = trace(); assert.equal(size.type, 'floating_con', 'Popup floats over a tiling desktop'); assert.ok(size.rect.width < 600);
  mkdirSync('artifacts', { recursive: true }); if (!polling) await page.screenshot({ path: 'artifacts/app-popup.png' });
  await press('-M', 'ctrl', 'v', '-m', 'ctrl');
  await page.getByRole('heading', { name: 'AI Detected' }).waitFor();
  assert.equal((await calls('/task')).at(-1).body.text, prose(6, 'First.')); 
  await page.getByText('The result held when passages were read on their own.').waitFor(); assert.equal((await calls('/bulk')).length, rereads + 1);
  if (!polling) await page.screenshot({ path: 'artifacts/app-result.png' });

  // --- Copying inside Trace is not a new request, Escape dismisses, and only real writing brings it back.
  await page.getByRole('button', { name: 'Copy edit prompt' }).click(); await wait(900);
  await page.getByRole('heading', { name: 'AI Detected' }).waitFor({ timeout: 500 });
  await press('-k', 'Escape'); await until(async () => !await visible(), 'Escape hides the popup');
  if (!polling) { copy(prose(5, 'Secret.'), '--sensitive'); await wait(700); assert.equal(await visible(), false, 'Private clipboard items are ignored'); }
  for (const text of ['short', 'const a = {b: [1]};\n'.repeat(60), 'https://example.com/x?y=1 '.repeat(60), '\0'.repeat(300)]) { copy(text); await wait(650); assert.equal(await visible(), false, 'Ignored: ' + text.slice(0, 20)); }

  if (polling) { copy(prose(5, 'Hinted.')); await until(visible, 'plain copy with polling'); await hide(); await wait(700); }

  // --- An unfinished draft is never wiped by a copy.
  await page.evaluate(() => window.trace.expand()); await until(visible, 'the full window opens');
  await page.getByRole('button', { name: 'New document' }).click(); await page.getByLabel('Text to analyze').fill('My own unfinished words.'); await hide(); await wait(300);
  copy(prose(4, 'Second.')); await until(visible, 'popup over a draft'); await page.getByText('You have an unfinished draft here.').waitFor();
  assert.equal(await page.getByLabel('Text to analyze').inputValue(), 'My own unfinished words.');
  await page.getByRole('button', { name: 'Replace draft' }).click();
  await focused('box ready after replacing'); await press('-M', 'ctrl', 'v', '-m', 'ctrl');
  await page.getByRole('heading', { name: 'AI Detected' }).waitFor();
  // After Trace has copied its own feedback, the next paste must be the new text and not that feedback.
  await page.getByRole('button', { name: 'Copy edit prompt' }).click(); await wait(300); await hide(); await wait(1500); copy(prose(8, 'Fresh.')); await until(visible, 'popup after own copy'); await focused('box ready after own copy'); await press('-M', 'ctrl', 'v', '-m', 'ctrl');
  await until(async () => (await calls('/task')).at(-1).body.text === prose(8, 'Fresh.'), 'paste after an own copy uses the new text'); await page.getByRole('heading', { name: 'AI Detected' }).waitFor();
  // Pasting over a finished result starts the next check without clicking anything.
  await page.evaluate(() => document.activeElement?.blur()); copy(prose(7, 'Third.')); await wait(700); await until(visible, 'popup stays'); await press('-M', 'ctrl', 'v', '-m', 'ctrl');
  await until(async () => (await calls('/task')).at(-1).body.text === prose(7, 'Third.'), 'pasting over a result'); await page.getByRole('heading', { name: 'AI Detected' }).waitFor();
  await page.getByRole('button', { name: 'See every passage' }).click(); await page.getByRole('heading', { name: 'Passages', exact: true }).waitFor(); await wait(600);
  // An overlay: the full window floats too, so it never takes screen space from other windows, and it can still be resized.
  const large = trace(); assert.equal(large.type, 'floating_con', 'Full window floats over a tiling desktop'); assert.ok(large.rect.width > 900 && large.rect.width < 1400);
  assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isResizable()), true, 'Full window can be resized'); assert.equal(others(), beside, 'The full window takes no space from other windows');
  // The window itself is clear; the page tints it as much as the setting says.
  const tint = () => page.evaluate(() => getComputedStyle(document.documentElement).backgroundColor);
  const usual = hyprland ? .75 : .9; assert.ok((await tint()).endsWith(usual + ')'), 'Clearer where the desktop blurs what is behind'); await page.evaluate(() => window.trace.save({ solid: .2 })); assert.equal((await page.evaluate(() => window.trace.settings())).solid, usual, 'Unreadable values are ignored');
  await page.getByRole('navigation').getByRole('button', { name: 'Settings' }).click(); await page.getByLabel(/See-through/).fill('40'); await until(async () => /0\.6\)$/.test(await tint()) && (await page.evaluate(() => window.trace.settings())).solid === .6, 'the slider changes and saves the glass');
  await page.getByRole('navigation').getByRole('button', { name: 'Document' }).click();
  await page.getByRole('button', { name: 'Small window' }).click(); await until(() => trace()?.rect.width < 600, 'back to the small window'); await page.evaluate(() => window.trace.expand()); await wait(500);
  if (!polling) await page.screenshot({ path: 'artifacts/app-full.png' });

  // --- Living with a tiling desktop: a real copy in another app, other workspaces, and always getting the keyboard.
  if (!polling) {
    await hide(); await wait(300);
    execFileSync('wtype', ['-M', 'ctrl', 'a', '-m', 'ctrl'], { env: desk }); await wait(200); execFileSync('wtype', ['-M', 'ctrl', 'c', '-m', 'ctrl'], { env: desk });
    await until(visible, 'popup after a real Ctrl+C in another app'); await focused('box ready after a real copy'); await press('-M', 'ctrl', 'v', '-m', 'ctrl');
    await until(async () => /^The bakery on the corner\s+I walk to the bakery most mornings, and the owner usually knows/.test((await calls('/task')).at(-1).body.text), 'text copied from a web page arrives without its formatting');
    await hide(); await wait(300); workspace(2); await wait(300); copy(prose(5, 'Elsewhere.')); await until(visible, 'popup on another workspace'); assert.equal(trace().workspace, '2', 'The popup comes to the workspace in use'); await hide(); workspace(1); await wait(300);
    const slow = []; for (let i = 0; i < 10; i++) {
      await hide(); await wait(120 + 90 * (i % 5)); const at = Date.now(); copy(prose(5, 'Again ' + i)); await until(() => trace()?.focused, 'keyboard focus, popup ' + i, 3000); slow.push(Date.now() - at);
      assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFocused()), true, 'Trace knows it has the keyboard');
    }
    console.log(`popup ready for Ctrl+V in ${Math.min(...slow)} to ${Math.max(...slow)} ms`); assert.equal(others(), beside, 'Other windows still have all of their space');
    await page.evaluate(() => window.trace.expand()); await wait(500);
  }

  // --- Bad days. Inconclusive passages are named in the copied prompt.
  const mock = value => app.evaluate((_, value) => { globalThis.mock = value; }, value);
  const nav = name => page.getByRole('navigation').getByRole('button', { name }).click();
  const paste = () => press('-M', 'ctrl', 'v', '-m', 'ctrl');
  const done = () => page.getByRole('heading', { name: 'AI Detected' }).waitFor();
  const reopen = async () => { await app.evaluate(({ app }) => app.emit('second-instance')); await until(visible, 'window reopens'); };
  const popup = async tag => { await hide(); await wait(1600); copy(prose(5, tag)); await until(visible, 'popup ' + tag); await focused('box ready ' + tag); };
  const sent = async () => (await calls('/task')).at(-1).body.text;
  await mock({ mixed: true }); await popup('Mixed.'); await paste(); await done();
  await page.getByRole('status').filter({ hasText: /inconclusive/i }).waitFor(); await page.getByRole('button', { name: /copy edit prompt/i }).click();
  await until(() => /passage 2/.test(spawnSync(polling ? 'xclip' : 'wl-paste', polling ? ['-selection', 'clipboard', '-o'] : ['-n'], { env: polling ? appEnv : desk }).stdout.toString().split('<draft-passage>')[0]), 'prompt says which passage was left out');
  // Copying during a check shows a notice, which changes when the check ends; the next paste is the new text.
  await mock({ hold: true }); await popup('Slow.'); await paste(); await until(async () => await sent() === prose(5, 'Slow.'), 'slow check started');
  await hide(); await wait(1600); copy(prose(5, 'Next.')); await until(visible, 'popup during a check');
  const notice = page.locator('.popup-notice'); await notice.waitFor(); const waiting = await notice.innerText();
  await mock({}); await done(); await until(async () => await notice.innerText() !== waiting, 'waiting notice updates');
  await paste(); await until(async () => await sent() === prose(5, 'Next.'), 'paste after waiting'); await done();
  // Pasting the same text again, or only a few words, must not cost anything.
  const sentSoFar = (await calls('/task')).length; await paste(); await wait(500); assert.equal((await calls('/task')).length, sentSoFar, 'The same text is not checked twice');
  copy('Just a few words.'); await wait(700); await paste(); await wait(500); assert.equal((await calls('/task')).length, sentSoFar, 'A short paste is not checked by itself');
  assert.equal(await page.getByLabel('Text to analyze').inputValue(), 'Just a few words.'); await page.getByLabel('Text to analyze').fill('');
  // No credits: a next step is offered and the pasted text survives. Then Escape and a new copy leave the box ready.
  await mock({ broke: true }); await popup('Broke.'); await paste();
  await page.getByRole('alert').locator('a[href*="pangram.com"]').waitFor();
  assert.equal(await page.getByLabel('Text to analyze').inputValue(), prose(5, 'Broke.'), 'Text is kept after an error');
  await mock({}); await press('-k', 'Escape'); await until(async () => !await visible(), 'Escape after an error'); await popup('Again.');
  // Closing during a check turns the popups off but keeps the check. Reopening shows it, and the next popup is ready to paste into.
  const stays = async (text, what) => { await wait(1600); copy(text); await wait(900); assert.equal(await visible(), false, what); };
  await mock({ hold: true }); await paste(); await until(async () => await sent() === prose(5, 'Again.'), 'check before closing'); closeTrace(); await until(async () => !await visible(), 'closing hides a running check');
  await stays(prose(5, 'Shut.'), 'No popup after closing'); await reopen(); await mock({}); await done(); await popup('Closed.');
  // The switch in the popup itself.
  const popups = page.getByRole('switch', { name: /^Popups/ }); assert.equal(await popups.getAttribute('aria-checked'), 'true');
  await popups.click(); await page.locator('[role=switch][aria-checked=false]').waitFor(); await wait(250); if (process.env.TRACE_SHOTS) await page.screenshot({ path: join(process.env.TRACE_SHOTS, 'popups-off.png') });
  await press('-k', 'Escape'); await until(async () => !await visible(), 'Escape with popups off'); await stays(prose(5, 'Quiet.'), 'No popup after switching them off');
  await reopen(); await popups.click(); await page.locator('[role=switch][aria-checked=true]').waitFor(); await popup('Loud.');
  // Deleting all history asks first.
  await page.evaluate(() => window.trace.expand()); await nav('Saved history'); const rows = () => page.locator('.history-row').count(), before = await rows(); assert.ok(before > 0);
  await page.getByRole('button', { name: /delete all/i }).click(); await page.getByRole('button', { name: /keep/i }).click(); assert.equal(await rows(), before, 'Keeping history keeps it');
  await nav('Document');

  // --- The private server refuses other programs, and the window refuses to leave Trace.
  assert.equal((await fetch(`http://127.0.0.1:${port}/api/credits`)).status, 403);
  await page.evaluate(() => { window.open('file:///etc/passwd'); location.href = 'https://example.com/'; }); await wait(300); assert.match(page.url(), new RegExp(`127.0.0.1:${port}`));

  // --- Fuzz: copies of every kind, in bursts, with pastes and random clicks between them.
  const kinds = [() => prose(3 + Math.floor(random() * 5), String(random())), () => '日本語の文章をここに書きます。今日は天気がいいです。'.repeat(8), () => prose(4) + '\ud83d\ude00\u202e\u0301\0<script>alert(1)</script>', () => prose(Math.floor(random() * 3000)), () => 'x', () => ' \n'.repeat(400), () => Buffer.from(Array.from({ length: 600 }, () => Math.floor(random() * 256)))];
  const end = Date.now() + (Number(process.env.FUZZ_SECONDS) || 25) * 1000; let steps = 0;
  while (Date.now() < end) {
    // File dialogs belong to the system and block the window until a person closes them, so clicks avoid them, and Quit.
    const step = pick(['copy', 'copy', 'burst', 'paste', 'click', 'click', 'click', 'hide', 'ipc', 'type']); steps++; actions.push(step);
    if (step === 'copy') copy(pick(kinds)());
    if (step === 'burst') for (let i = 0; i < 6; i++) copy(pick(kinds)());
    if (step === 'paste' && await visible()) await press('-M', 'ctrl', 'v', '-m', 'ctrl');
    if (step === 'type' && await visible()) await press(pick(['hello', 'a b c', '日本']));
    if (step === 'hide') await hide();
    if (step === 'ipc') await page.evaluate(v => Promise.allSettled([window.trace.save(v), window.trace.save({ keys: v }), window.trace.expand(v)]), pick([null, 5, 'x', [], { keys: null }, { keys: { pangram: 7 } }, { watch: 'no' }, { keys: { pangram: 'bad\nkey-aaaaaa' } }]));
    if (step === 'click') await page.evaluate(n => { const all = [...document.querySelectorAll('button:not(:disabled),summary,select,input[type=radio]')].filter(e => e.offsetParent && !/Import|Download|Export|Quit/.test(e.textContent + e.ariaLabel)); const e = all[n % (all.length || 1)]; if (e?.tagName === 'SELECT') { e.selectedIndex = n % e.options.length; e.dispatchEvent(new Event('change', { bubbles: true })); } else e?.click(); }, Math.floor(random() * 1e6));
    await wait(60);
  }
  assert.deepEqual(errors, [], `FUZZ_SEED=${seed0}`);

  // --- After all that, the main path still works, and one watcher process is running.
  await page.evaluate(() => window.trace.save({ watch: true })); await page.reload(); await page.getByRole('heading', { level: 1 }).waitFor();
  await hide(); await wait(1500); copy(prose(5, 'Last.')); await until(visible, 'popup after fuzzing'); await page.getByText(/You copied/).waitFor();
  await focused('box ready after fuzzing'); await press('-M', 'ctrl', 'v', '-m', 'ctrl');
  await page.getByRole('heading', { name: 'AI Detected' }).waitFor(); await until(async () => (await calls('/task')).at(-1).body.text === prose(5, 'Last.'), 'last paste was checked');
  const watchers = () => spawnSync('pgrep', ['-f', '-P', String(app.process().pid), 'wl-paste']).stdout.toString().trim().split('\n').filter(Boolean).length;
  if (!polling) assert.equal(watchers(), 1);

  // --- Turning it off stops the popup. Key, choice and history survive a restart.
  await page.evaluate(() => window.trace.save({ watch: false })); await hide(); await wait(300); copy(prose(5, 'Off.')); await wait(900); assert.equal(await visible(), false, 'No popup when turned off');
  await page.waitForFunction(() => indexedDB.databases().then(d => d.length > 0));
  // Closing during a check: it finishes, is saved, and then the app and its clipboard watcher are gone.
  const gone = async (pid, what) => { await until(() => spawnSync('kill', ['-0', String(pid)]).status === 1, what, 15000); if (!polling) assert.equal(spawnSync('pgrep', ['-f', 'wl-paste --type text --watch'], { env: desk }).stdout.toString().split('\n').filter(id => { try { return readFileSync(`/proc/${id}/environ`, 'utf8').includes(root); } catch { return false; } }).length, 0, 'No watcher is left behind'); };
  const pid = app.process().pid; await mock({ hold: true }); await reopen(); await page.evaluate(() => window.trace.expand()); await page.getByRole('button', { name: 'New document' }).click();
  await page.getByLabel('Text to analyze').fill(prose(5, 'Kept.')); await page.getByLabel('Document title').fill('Kept'); await page.getByRole('button', { name: 'Analyze text' }).click(); await until(async () => await sent() === prose(5, 'Kept.'), 'check before the last close');
  closeTrace(); await until(async () => !await visible(), 'closing with a check running'); await mock({}); await gone(pid, 'the app quits when the check is done');
  // Simulated keyboards from the fuzzing are gone; a restarted app should meet a normal one, as it would on a real desk.
  if (!polling) { helpers.pop().kill(); helpers.push(spawn('wtype', ['-k', 'Shift_L', '-s', '900000'], { env: desk, stdio: 'ignore' })); await wait(300); }
  page = await launch('--background'); await wait(500); assert.equal(await visible(), false, 'Starts hidden in the background');
  const saved = await page.evaluate(() => window.trace.settings()); assert.deepEqual(saved, { watch: false, solid: .6, keys: { pangram: true, anthropic: false }, watchProblem: null });
  await page.evaluate(() => [...document.querySelectorAll('nav button')].find(b => b.textContent === 'Saved history').click()); await page.locator('.history-row').filter({ hasText: 'Kept' }).waitFor();
  // A second launch opens the first instead of starting another.
  spawnSync(process.env.TRACE_APP_BIN || 'node_modules/.bin/electron', [...(process.env.TRACE_APP_BIN ? [] : ['.']), `--user-data-dir=${profile}`, '--disable-gpu'], { env: appEnv, timeout: 10000 });
  await until(visible, 'second launch opens the running app');
  // With nothing in progress, closing the window quits right away.
  const idle = app.process().pid; await wait(500); closeTrace(); await gone(idle, 'closing the window quits');
  // Sway and Hyprland started from a console leave the session type at "tty". Trace has to open there too, as a Wayland window.
  if (!polling) {
    const bin = process.env.TRACE_APP_BIN || 'node_modules/.bin/electron';
    spawn(bin, [...(process.env.TRACE_APP_BIN ? [] : ['.']), `--user-data-dir=${profile}`, '--disable-gpu'], { env: { ...appEnv, XDG_SESSION_TYPE: 'tty' }, stdio: 'ignore' });
    await until(() => trace()?.type === 'floating_con', 'opens when the desktop was started from a console', 12000); helpers.push({ kill: () => spawnSync('pkill', ['-f', profile]) });
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify({ passed: true, desktop: polling ? 'X11' : hyprland ? 'Hyprland' : 'Sway', packaged: !!process.env.TRACE_APP_BIN, fuzzSteps: steps, seed: seed0, launches: launched }));
} catch (error) {
  // Show what was on screen, since a random run is hard to watch.
  const page = app?.windows()[0]; console.error('Last actions:', actions.slice(-12).join(' '));
  if (page) { await page.screenshot({ path: '.tmp-app-failure.png', timeout: 3000 }).catch(() => {}); console.error('Checked texts:', JSON.stringify((await app.evaluate(() => globalThis.calls.filter(c => c.path === '/task').map(c => c.body.text.length + ' ' + c.body.text.slice(0, 14))).catch(() => [])).slice(-4))); console.error('Keys received:', await page.evaluate(() => window.keyLog).catch(() => '?')); console.error('Page:', JSON.stringify((await page.locator('body').innerText({ timeout: 3000 }).catch(() => '')).slice(0, 700))); }
  throw error;
} finally {
  await app?.close().catch(() => {}); helpers.forEach(h => h.kill()); sway.kill(); await wait(300); rmSync(root, { recursive: true, force: true });
}
