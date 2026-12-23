// Adds the built app to this user's application launcher.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Must stay equal to "desktopName" in package.json, or the desktop cannot match the window to this entry and its icon.
const ID = 'io.github.davidrencse.trace';
const root = fileURLToPath(new URL('..', import.meta.url));
// electron-builder adds the processor to the folder name on everything except x64.
const program = join(root, 'release', process.arch === 'x64' ? 'linux-unpacked' : `linux-${process.arch}-unpacked`, 'trace-pangram');
if (!existsSync(program)) { console.error(`Trace is not built yet. Run: npm run app:install\nLooked for ${program}`); process.exit(1); }
// Characters with a special meaning inside a quoted Exec value.
const quoted = '"' + program.replace(/[\\"`$]/g, '\\$&').replace(/\\/g, '\\\\').replace(/%/g, '%%') + '"';
const folder = join(process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'applications'), entry = join(folder, ID + '.desktop');
mkdirSync(folder, { recursive: true });
writeFileSync(entry, `[Desktop Entry]\nType=Application\nName=Trace\nComment=Check copied writing with Pangram\nExec=${quoted}\nIcon=${join(root, 'desktop/icon.png')}\nCategories=Office;\nStartupWMClass=${ID}\n`);
console.log('Added Trace to your app launcher: ' + entry);
