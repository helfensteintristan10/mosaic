// Downloaded voices for reading answers aloud: Piper voices (a .onnx file plus its .onnx.json),
// kept in ~/.mosaic/voices and spoken by the free, offline Piper program. Used by the bridge.
import { spawn } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { homedir } from 'node:os';

export const VOICES_DIR = process.env.MOSAIC_VOICES || join(homedir(), '.mosaic', 'voices');

// "en_US-lessac-medium.onnx.json" -> ["en_US-lessac-medium", ".onnx.json"]. Only plain names, so a file can't escape the folder.
export function voiceFile(fileName) {
  const m = String(fileName).match(/^([\w.-]{1,100}?)(\.onnx\.json|\.onnx)$/i);
  if (!m || m[1].startsWith('.')) throw new Error(`"${fileName}" is not a Piper voice file. Import the .onnx file and its .onnx.json file.`);
  return [m[1], m[2].toLowerCase()];
}

export function listVoices(dir = VOICES_DIR) {
  let files = []; try { files = readdirSync(dir); } catch {}
  return files.filter(f => f.endsWith('.onnx') && files.includes(f + '.json')).map(f => {
    const name = f.slice(0, -5);
    let cfg = {}; try { cfg = JSON.parse(readFileSync(join(dir, f + '.json'), 'utf8')); } catch {}
    return { name, language: cfg.language?.name_english || cfg.espeak?.voice || '', speakers: cfg.num_speakers || 1, quality: cfg.audio?.quality || '' };
  });
}

export function saveVoiceFile(fileName, buf, dir = VOICES_DIR) {
  const [name, ext] = voiceFile(fileName);
  if (ext === '.onnx.json') { try { JSON.parse(buf.toString('utf8')); } catch { throw new Error(`${fileName} is not valid JSON.`); } }
  else if (buf.length < 1000) throw new Error(`${fileName} is too small to be a voice.`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name + ext), buf);
  return { name, ready: existsSync(join(dir, name + '.onnx')) && existsSync(join(dir, name + '.onnx.json')) };
}

export function deleteVoice(name, dir = VOICES_DIR) {
  voiceFile(name + '.onnx');
  for (const ext of ['.onnx', '.onnx.json']) rmSync(join(dir, name + ext), { force: true });
}

const PY = process.platform === 'win32' ? 'py' : 'python3';
// Tries "piper", then "python -m piper" (pip on Windows often leaves piper.exe off PATH).
function runPiper(args, input) {
  const once = (cmd, a) => new Promise((ok, bad) => {
    const p = spawn(cmd, a, { stdio: ['pipe', 'pipe', 'pipe'] });
    const out = [], err = [];
    p.stdout.on('data', d => out.push(d)); p.stderr.on('data', d => err.push(d));
    p.on('error', bad);
    p.on('close', code => code === 0 ? ok(Buffer.concat(out)) : bad(new Error(`Piper failed: ${Buffer.concat(err).toString().trim().slice(-500)}`)));
    p.stdin.end(input);
  });
  return once('piper', args).catch(e => {
    if (e.code !== 'ENOENT') throw e;
    return once(PY, ['-m', 'piper', ...args]).catch(e2 => {
      throw e2.code === 'ENOENT' || /No module named piper/.test(e2.message) ? new Error('Piper is not installed. Press "Install Piper" in Settings → Voice.') : e2;
    });
  });
}

// speed 1 = normal; Piper's length scale is the opposite (2 = half as fast).
export function speakWith(name, text, { speed = 1, speaker = 0 } = {}, dir = VOICES_DIR) {
  voiceFile(name + '.onnx');
  const model = join(dir, name + '.onnx');
  if (!existsSync(model)) return Promise.reject(new Error(`Voice "${name}" is not imported.`));
  const s = Math.min(Math.max(Number(speed) || 1, 0.25), 4);
  return runPiper(['-m', model, '-f', '-', '--length-scale', String(1 / s), '-s', String(Number(speaker) || 0)], String(text).slice(0, 20000));
}

export function installPiper() {
  return new Promise((ok, bad) => {
    const p = spawn(PY, ['-m', 'pip', 'install', '--user', 'piper-tts'], { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    p.stdout.on('data', d => { out = (out + d).slice(-2000); }); p.stderr.on('data', d => { out = (out + d).slice(-2000); });
    p.on('error', e => bad(new Error(e.code === 'ENOENT' ? 'Python is not installed. Install Python 3 from python.org (tick "Add to PATH"), then press Install Piper again.' : e.message)));
    p.on('close', code => code === 0 ? ok({ ok: true }) : bad(new Error(`Installing Piper failed: ${out.trim().slice(-600)}`)));
  });
}
