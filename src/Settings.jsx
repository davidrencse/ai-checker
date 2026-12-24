import React, { useState } from 'react';
import { Check, X } from 'lucide-react';

const KEYS = [['pangram', 'Pangram API key', 'Needed to check text. It connects Trace to your own Pangram account, which pays for each check.', 'https://www.pangram.com/', 'Get one from Pangram'], ['anthropic', 'Anthropic API key', 'Optional. Lets Claude write edit notes when you ask for them.', 'https://platform.claude.com/', 'Get one from Anthropic']];

export const WATCH_PROBLEMS = {
  missing: 'Trace cannot notice what you copy yet. Install the wl-clipboard package, and it starts by itself a few seconds later.',
  unsupported: 'This desktop does not let apps notice what you copy. Open Trace and paste your text instead.',
};
// Electron puts the channel name in front of an error; show only the part written for people.
export const plainError = e => e.message.replace(/^Error invoking remote method '[^']*': (Error: )?/, '');

export default function Settings({ settings, onSave }) {
  const [values, setValues] = useState({}), [message, setMessage] = useState(null), [saving, setSaving] = useState(false);
  async function save(change, done, about) {
    setSaving(true); setMessage(null);
    try { await onSave(change); setMessage({ about, text: done }); return true; }
    catch (e) { setMessage({ about, error: true, text: plainError(e) }); return false; }
    finally { setSaving(false); }
  }
  // Follow the slider at once; saving catches up.
  const [dragged, setDragged] = useState(null), through = dragged ?? Math.round((1 - (settings?.solid ?? .75)) * 100);
  function seeThrough(value) { setDragged(value); document.documentElement.style.setProperty('--solid', 1 - value / 100); onSave({ solid: 1 - value / 100 }).catch(() => {}); }
  async function submit(event) {
    event.preventDefault();
    if (await save({ keys: values }, values.pangram ? 'Key saved. Pangram accepted it.' : 'Key saved.', 'keys')) setValues({});
  }
  const note = about => message?.about === about && <p className="settings-message" role={message.error ? 'alert' : 'status'}>{message.error ? <X size={16} /> : <Check size={16} />}{message.text}</p>;
  return <>
    <div className="page-heading"><div><h1>Settings</h1><p>Saved on this computer.</p></div></div>
    {settings && <div className="sections app-settings">
      <section><h2>Popup</h2><div>
        <label className="watch-setting"><input type="checkbox" checked={settings.watch} disabled={saving} onChange={e => save({ watch: e.target.checked }, e.target.checked ? 'Trace will pop up when you copy writing.' : 'Trace will stay hidden when you copy.', 'popup')} /><span><strong>Pop up when I copy writing</strong>Appears when you copy 40 or more words of prose in any app while Trace is open. Copied text stays on this computer until you paste it into Trace.</span></label>
        {WATCH_PROBLEMS[settings.watchProblem] && <p className="settings-message" role="status"><X size={16} />{WATCH_PROBLEMS[settings.watchProblem]}</p>}
        {note('popup')}
      </div></section>
      <section><h2>Window</h2><div>
        <label className="glass-setting"><strong>See-through</strong><span>How much of what is behind Trace shows through. Turn it down if text is hard to read over a bright page.</span><input type="range" min="0" max="50" value={through} aria-valuetext={`${through}%`} onChange={e => seeThrough(Number(e.target.value))} /></label>
      </div></section>
      <section><h2>Accounts</h2><form onSubmit={submit}>
        {KEYS.map(([id, label, help, url, link]) => <label key={id}><strong>{label} {settings.keys[id] && <em>Saved</em>}</strong><span>{help} {settings.keys[id] && 'Enter a new key to replace the saved one. '}<a href={url} target="_blank" rel="noreferrer">{link}</a></span><input type="password" autoComplete="off" spellCheck={false} value={values[id] || ''} placeholder={settings.keys[id] ? '••••••••••••' : 'Paste your key'} onChange={e => setValues({ ...values, [id]: e.target.value })} /></label>)}
        <button className="button primary" disabled={saving || !Object.values(values).some(v => v.trim())}>{saving ? 'Checking…' : 'Save keys'}</button>
        {note('keys')}
      </form></section>
      <section><h2>Quit</h2><div><p className="quit-note">Closing the window turns Trace off, and nothing pops up until you open it again. Esc in the small window only hides it, ready for your next copy.</p><button className="button" onClick={() => window.trace.quit()}>Quit Trace</button></div></section>
    </div>}
  </>;
}
