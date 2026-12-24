import { chmodSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

// How solid the window is. Below half, text stops being readable over a bright page.
const SOLID = { least: .5, most: 1 };
const solid = value => typeof value === 'number' && value >= SOLID.least && value <= SOLID.most ? value : null;
const KEYS = { pangram: 'PANGRAM_API_KEY', anthropic: 'ANTHROPIC_API_KEY' };
export class SettingsStore {
  constructor(folder, env = process.env, usual = .75) { this.folder = folder; this.env = env; this.usual = usual; this.file = join(folder, 'settings.json'); mkdirSync(folder, { recursive: true }); this.data = this.read(); this.apply(); }
  read() {
    try { const saved = JSON.parse(readFileSync(this.file, 'utf8')); return { watch: saved?.watch !== false, solid: solid(saved?.solid), keys: Object.fromEntries(Object.keys(KEYS).filter(id => typeof saved?.keys?.[id] === 'string' && saved.keys[id]).map(id => [id, saved.keys[id]])) }; }
    catch { return { watch: true, solid: null, keys: {} }; }
  }
  apply() { for (const [id, name] of Object.entries(KEYS)) if (this.data.keys[id]) this.env[name] = this.data.keys[id]; }
  // The window only ever learns whether a key exists, never the key.
  describe() { return { watch: this.data.watch, solid: this.data.solid ?? this.usual, keys: Object.fromEntries(Object.entries(KEYS).map(([id, name]) => [id, !!this.env[name]])) }; }
  save(change) {
    const next = { watch: typeof change?.watch === 'boolean' ? change.watch : this.data.watch, solid: solid(change?.solid) ?? this.data.solid, keys: { ...this.data.keys } };
    for (const id of Object.keys(KEYS)) {
      const value = change?.keys?.[id];
      if (value === undefined || value === '') continue;
      if (typeof value !== 'string' || !/^[\x21-\x7e]{8,400}$/.test(value.trim())) throw new Error('That does not look like an API key. Copy it again without spaces or line breaks.');
      next.keys[id] = value.trim();
    }
    // Write beside the file and rename, so a crash cannot leave half a settings file. Only this user may read it.
    const temporary = this.file + '.tmp';
    writeFileSync(temporary, JSON.stringify(next, null, 2), { mode: 0o600 }); chmodSync(temporary, 0o600); renameSync(temporary, this.file);
    this.data = next; this.apply();
    return this.describe();
  }
}
