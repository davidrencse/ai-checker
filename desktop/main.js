import { app, BrowserWindow, Menu, Tray, clipboard, dialog, ipcMain, nativeImage, screen, session, shell } from 'electron';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, readlinkSync, rmdirSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadEnv, startServer } from '../server.js';
import { copyText, countWords, looksLikeWriting, watchClipboard } from './capture.js';
import { SettingsStore } from './settings.js';

// History is stored per address, so the port has to stay the same between launches.
const PORT = Number(process.env.TRACE_APP_PORT) || 47831, HOME = `http://127.0.0.1:${PORT}/`;
const file = name => fileURLToPath(new URL(name, import.meta.url));
const SIZES = { popup: [460, 620], full: [1180, 860] };
// Frosted glass, in whatever way each system provides it. On Linux the desktop decides whether to blur what is behind.
const GLASS = process.platform === 'win32' ? { backgroundMaterial: 'acrylic' } : process.platform === 'darwin' ? { vibrancy: 'under-window', visualEffectState: 'active' } : { transparent: true };
let window, tray, settings, stopWatching = null, mode = 'full', quitting = false, pageReady = false, waiting = null, ownCopyAt = 0, crashedAt = 0, checkingFocus, unlocking;

function setMode(next) {
  mode = next;
  const [width, height] = SIZES[mode], area = screen.getDisplayNearestPoint(screen.getCursorScreenPoint()).workArea;
  // Trace lies over other windows, so some of the desktop always stays visible around it.
  const size = [Math.min(width, Math.round(area.width * .92)), Math.min(height, Math.round(area.height * .88))];
  window.setResizable(true); window.setSize(...size); window.setResizable(mode === 'full');
  window.setAlwaysOnTop(mode === 'popup');
  window.setPosition(Math.round(area.x + (area.width - size[0]) / 2), Math.round(area.y + (area.height - size[1]) / 2));
  window.webContents.send('mode', mode);
}
function present(tries = 3) {
  clearTimeout(checkingFocus);
  if (window.isMinimized()) window.restore();
  // Wayland does not let an app raise a visible window, but a newly shown one appears in front.
  if (process.platform === 'linux' && window.isVisible() && !window.isFocused()) window.hide();
  // A tiling window manager gives a resizable window its own share of the screen and floats one with a fixed size.
  // So Trace always appears with a fixed size, and the full window can be resized once it is floating.
  clearTimeout(unlocking);
  if (process.platform === 'linux' && !window.isVisible()) window.setResizable(false);
  window.show(); window.focus(); window.webContents.focus();
  if (process.platform === 'linux' && mode === 'full') unlocking = setTimeout(() => { if (!window.isDestroyed()) window.setResizable(true); }, 300);
  // Now and then a compositor shows a window without giving it the keyboard, and the paste would go to the app behind it. Showing it again settles that.
  if (process.platform === 'linux' && tries > 1) checkingFocus = setTimeout(() => { if (!window.isDestroyed() && window.isVisible() && !window.isFocused()) present(tries - 1); }, 160);
}
function show(next) { if (mode !== next || !window.isVisible()) { if (window.isVisible()) window.hide(); setMode(next); } present(); }
// Trace opens small. The full window is one click away.
function open() { if (window.isVisible()) present(); else show('popup'); }
function copied(text) {
  // Copying inside Trace, such as "Copy edit prompt", is not a request to check it. A window whose page crashed while hidden can still claim focus.
  if (window.isDestroyed() || (window.isVisible() && window.isFocused()) || Date.now() - ownCopyAt < 1500 || !looksLikeWriting(text)) return;
  if (!window.isVisible()) setMode('popup');
  present();
  const message = { words: countWords(text) };
  if (pageReady) window.webContents.send('copied', message); else waiting = message;
}
function updateWatching() {
  if (settings.data.watch && !stopWatching) stopWatching = watchClipboard({ clipboard, onText: copied });
  if (!settings.data.watch && stopWatching) { stopWatching(); stopWatching = null; }
  tray?.setContextMenu(Menu.buildFromTemplate([
    { label: 'Open Trace', click: open },
    { label: 'Pop up when I copy writing', type: 'checkbox', checked: settings.data.watch, click: item => { settings.save({ watch: item.checked }); updateWatching(); } },
    { type: 'separator' },
    { label: 'Quit Trace', click: () => app.quit() },
  ]));
}
function createWindow() {
  window = new BrowserWindow({ show: false, width: SIZES.full[0], height: SIZES.full[1], minWidth: 380, minHeight: 480, title: 'Trace', icon: file('icon.png'), backgroundColor: '#00000000', ...GLASS, webPreferences: { preload: file('preload.cjs'), sandbox: true, contextIsolation: true, nodeIntegration: false } });
  window.on('close', event => {
    if (quitting) return;
    event.preventDefault();
    // Only a window that is showing can leave full screen; left alone, the next popup would fill the screen too.
    if (window.isFullScreen()) window.setFullScreen(false);
    if (window.isMaximized()) window.unmaximize();
    window.hide();
  });
  window.on('page-title-updated', event => event.preventDefault());
  // The window shows Trace and nothing else; web links open in the normal browser.
  window.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:\/\//i.test(url) && !url.startsWith(HOME)) shell.openExternal(url); return { action: 'deny' }; });
  window.webContents.on('will-navigate', (event, url) => { if (new URL(url).origin !== new URL(HOME).origin) event.preventDefault(); });
  // Not did-start-loading: a blocked link starts loading too, and the page that stays would never report ready again.
  window.webContents.on('did-navigate', () => { pageReady = false; });
  window.webContents.on('render-process-gone', () => {
    // A page that crashes as soon as it opens must not restart in a tight loop.
    pageReady = false; const delay = Date.now() - crashedAt < 10_000 ? 10_000 : 0; crashedAt = Date.now();
    setTimeout(() => { if (!quitting) window.loadURL(HOME).catch(() => {}); }, delay);
  });
}
function handle(channel, action) {
  ipcMain.handle(channel, (event, value) => {
    if (event.sender !== window?.webContents || !event.senderFrame?.url.startsWith(HOME)) throw new Error('Not allowed.');
    return action(value);
  });
}
async function start() {
  settings = new SettingsStore(app.getPath('userData'));
  if (!app.isPackaged) loadEnv(file('../.env'));
  const token = randomBytes(24).toString('hex');
  try { await startServer({ port: PORT, production: true, token }); }
  catch (error) { dialog.showErrorBox('Trace could not start', error.code === 'EADDRINUSE' ? `Another program is using port ${PORT}. Close it, then open Trace again.` : error.message); app.exit(1); return; }
  session.defaultSession.webRequest.onBeforeSendHeaders({ urls: [HOME + '*'] }, (details, done) => done({ requestHeaders: { ...details.requestHeaders, 'x-trace-token': token } }));
  session.defaultSession.setPermissionRequestHandler((contents, permission, done) => done(permission === 'clipboard-sanitized-write'));
  // Without this, Electron answers "granted" to every permission check, including reading the clipboard.
  session.defaultSession.setPermissionCheckHandler((contents, permission) => permission === 'clipboard-sanitized-write');
  session.defaultSession.on('will-download', (event, item) => item.setSaveDialogOptions({ title: 'Save from Trace', defaultPath: join(app.getPath('downloads'), item.getFilename()) }));
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
  handle('ready', () => { pageReady = true; const message = waiting; waiting = null; return { mode, message }; });
  handle('copying', () => { ownCopyAt = Date.now(); });
  handle('copy', async text => { if (typeof text !== 'string') throw new Error('Nothing to copy.'); ownCopyAt = Date.now(); await copyText(text, { clipboard }); });
  handle('expand', () => show('full'));
  handle('shrink', () => show('popup'));
  handle('hide', () => { clearTimeout(checkingFocus); window.hide(); });
  handle('settings', () => settings.describe());
  handle('save', change => { const saved = settings.save(change); updateWatching(); return saved; });
  createWindow();
  try { tray = new Tray(nativeImage.createFromPath(file('icon.png')).resize({ width: 22, height: 22 })); tray.setToolTip('Trace'); tray.on('click', open); } catch { /* Opening Trace again shows the window when there is no tray. */ }
  updateWatching();
  await window.loadURL(HOME);
  if (!process.argv.includes('--background')) open();
}
// Updating replaces Trace's files while the old copy keeps running, and that copy would answer every launch from then on.
// So a new version asks a replaced copy to quit and takes its place. Installers do this themselves on Windows and macOS.
function retireReplacedCopy() {
  if (process.platform !== 'linux') return;
  try {
    const pid = Number(readlinkSync(join(app.getPath('userData'), 'SingletonLock')).split('-').at(-1)), program = () => readlinkSync(`/proc/${pid}/exe`);
    if (!pid || basename(program()) !== basename(process.execPath) + ' (deleted)') return;
    process.kill(pid, 'SIGTERM');
    // Looking for its program fails once it has gone, which ends the wait.
    for (let waited = 0; ; waited += 50) { Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50); program(); if (waited === 4000) process.kill(pid, 'SIGKILL'); if (waited > 6000) return; }
  } catch { /* No other copy is running. */ }
}
retireReplacedCopy();
if (!app.requestSingleInstanceLock()) {
  // Usually Trace is already running, and it shows itself. A folder that cannot be written fails the same way, so try it.
  const folder = app.getPath('userData');
  try { rmdirSync(mkdtempSync(join(folder, 'check-'))); app.quit(); }
  catch { app.whenReady().then(() => { dialog.showErrorBox('Trace could not start', `Trace cannot write to its own folder:\n${folder}\n\nCheck that your account may change that folder and that the disk is not full, then open Trace again.`); app.exit(1); }); }
} else {
  app.on('second-instance', (event, argv = []) => { if (window && !argv.includes('--background')) open(); });
  app.on('activate', () => { if (window) open(); });
  app.on('before-quit', () => { quitting = true; });
  app.on('will-quit', () => stopWatching?.());
  app.on('window-all-closed', () => app.quit());
  for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => app.quit());
  app.whenReady().then(start).catch(error => { dialog.showErrorBox('Trace could not start', error.message); app.exit(1); });
}
