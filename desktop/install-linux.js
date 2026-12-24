// Adds the built app to this user's application launcher.
import { spawnSync } from 'node:child_process';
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
// A ceiling the kernel enforces, about four times what Trace normally uses. Launchers tend to move only the first process out of the
// desktop's own group, so without this a fault in Trace would count against the desktop, and could take it down too.
// At the ceiling only the process that grew is stopped, and Trace loads its page again. ExitType lets Trace restart itself (see main.js).
const limits = ['--user', '--quiet', '--collect', '--expand-environment=no', '-p', 'MemoryMax=1500M', '-p', 'MemorySwapMax=512M', '-p', 'OOMPolicy=continue', '-p', 'ExitType=cgroup'];
const session = ['PATH', 'DISPLAY', 'XAUTHORITY', 'WAYLAND_DISPLAY', 'XDG_SESSION_TYPE', 'XDG_CURRENT_DESKTOP', 'HYPRLAND_INSTANCE_SIGNATURE', 'SWAYSOCK'].flatMap(name => ['-E', name]);
const limited = spawnSync('systemd-run', [...limits, ...session, '--wait', 'true'], { stdio: 'ignore', timeout: 10_000 }).status === 0;
const command = (limited ? ['systemd-run', ...limits, ...session, quoted] : [quoted]).join(' ');
const folder = join(process.env.XDG_DATA_HOME || join(homedir(), '.local/share'), 'applications'), entry = join(folder, ID + '.desktop');
mkdirSync(folder, { recursive: true });
writeFileSync(entry, `[Desktop Entry]\nType=Application\nName=Trace\nComment=Check copied writing with Pangram\nExec=${command}\nIcon=${join(root, 'desktop/icon.png')}\nCategories=Office;\nStartupWMClass=${ID}\n`);
console.log('Added Trace to your app launcher: ' + entry);
console.log(limited ? 'Trace can use at most 1.5 GB of memory.' : 'No memory limit was set, because systemd-run is not available here.');
