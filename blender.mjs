// Blender for Mosaic's agents: find, install and start Blender with Mosaic's add-on
// (blender/mosaic_blender.py), then pass commands to it. Used by the bridge.
import { spawn, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ADDON = join(dirname(fileURLToPath(import.meta.url)), 'blender', 'mosaic_blender.py').replace('app.asar', 'app.asar.unpacked');
const PORT = Number(process.env.MOSAIC_BLENDER_PORT) || 43171;
const TOKEN = randomBytes(18).toString('base64url'); // new each run: only this Mosaic can talk to the Blender it started
let child = null;

const onPath = cmd => { try { execFileSync(process.platform === 'win32' ? 'where' : 'which', [cmd], { stdio: 'ignore' }); return true; } catch { return false; } };
// "Blender 4.2" sorts after "Blender 4.10"? Compare the numbers, not the text.
const byVersion = (a, b) => b.localeCompare(a, undefined, { numeric: true });

export function findBlender(platform = process.platform, env = process.env, exists = existsSync, list = readdirSync, has = onPath) {
  if (env.MOSAIC_BLENDER && exists(env.MOSAIC_BLENDER)) return env.MOSAIC_BLENDER;
  if (platform === 'win32') {
    for (const root of [env.ProgramFiles || 'C:\\Program Files', env.LOCALAPPDATA && join(env.LOCALAPPDATA, 'Programs')].filter(Boolean)) {
      const base = join(root, 'Blender Foundation');
      let dirs = []; try { dirs = list(base).sort(byVersion); } catch {}
      for (const d of dirs) if (exists(join(base, d, 'blender.exe'))) return join(base, d, 'blender.exe');
    }
  }
  if (platform === 'darwin') for (const p of ['/Applications/Blender.app/Contents/MacOS/Blender', join(env.HOME || '', 'Applications/Blender.app/Contents/MacOS/Blender')]) if (exists(p)) return p;
  if (platform === 'linux' && exists('/snap/bin/blender')) return '/snap/bin/blender';
  return has('blender') ? 'blender' : null;
}

export async function blenderCall(body, fetchFn = fetch) {
  let r;
  try {
    r = await fetchFn(`http://127.0.0.1:${PORT}/`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${TOKEN}` }, body: JSON.stringify(body) });
  } catch { throw new Error('Blender is not running. Press "Start Blender" in Mosaic (🧊 panel on the right).'); }
  if (r.status === 403) throw new Error(`Another program uses port ${PORT}, or that Blender was started by another Mosaic. Close it and press "Start Blender".`);
  return r.json();
}

export async function startBlender() {
  try { const j = await blenderCall({ action: 'scene' }); if (j.ok) return { ok: true, already: true, version: j.version }; } catch {}
  const exe = findBlender();
  if (!exe) throw new Error('Blender is not installed (or Mosaic can\'t find it). Press "Install Blender", or set MOSAIC_BLENDER to the path of blender.exe.');
  child = spawn(exe, ['--python', ADDON], { env: { ...process.env, MOSAIC_BLENDER_TOKEN: TOKEN, MOSAIC_BLENDER_PORT: String(PORT) }, stdio: 'ignore' });
  child.on('exit', () => { child = null; });
  let failed = null; child.on('error', e => { failed = e; });
  for (let i = 0; i < 120; i++) { // Blender can take a while to open the first time
    await new Promise(r => setTimeout(r, 500));
    if (failed) throw new Error(`Could not start Blender: ${failed.message}`);
    if (!child) throw new Error('Blender closed right after starting.');
    try { const j = await blenderCall({ action: 'scene' }); if (j.ok) return { ok: true, version: j.version }; } catch {}
  }
  throw new Error('Blender started but did not connect within a minute.');
}

// One click installs Blender with the system's own package manager. The OS may still ask you to confirm.
export function installCommand(platform = process.platform, has = onPath) {
  if (platform === 'win32') return ['winget', ['install', '--id', 'BlenderFoundation.Blender', '-e', '--accept-package-agreements', '--accept-source-agreements']];
  if (platform === 'darwin' && has('brew')) return ['brew', ['install', '--cask', 'blender']];
  return null;
}
export function installBlender() {
  const cmd = installCommand();
  if (!cmd) throw new Error(process.platform === 'linux'
    ? 'Install Blender from your software center, or in a terminal: sudo snap install blender --classic'
    : 'Download Blender from https://www.blender.org/download/ and install it, then press "Start Blender".');
  return new Promise((ok, bad) => {
    const p = spawn(cmd[0], cmd[1], { shell: process.platform === 'win32' });
    let out = '';
    p.stdout?.on('data', d => { out = (out + d).slice(-3000); }); p.stderr?.on('data', d => { out = (out + d).slice(-3000); });
    p.on('error', e => bad(new Error(e.code === 'ENOENT' ? `${cmd[0]} is not available. Download Blender from https://www.blender.org/download/ instead.` : e.message)));
    p.on('close', code => code === 0 || findBlender() ? ok({ ok: true, output: out.trim().slice(-600) }) : bad(new Error(`Install failed (code ${code}): ${out.trim().slice(-600)}`)));
  });
}
