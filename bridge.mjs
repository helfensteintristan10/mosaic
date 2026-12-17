// Mosaic bridge: lets Mosaic use the AI subscriptions you are signed in to on this
// computer (Claude Code, Codex, Gemini CLI) by running their official command-line
// tools. Speaks the OpenAI chat format, so Mosaic treats it like any provider.
//
//   node bridge.mjs            (then paste the printed key into Mosaic → Settings → Providers → "My subscriptions")
//
// Env: MOSAIC_PORT (default 4317), MOSAIC_WORKDIR (folder the agents work in, default: current folder),
//      MOSAIC_TOKEN (fixed key instead of a random one).
import http from 'node:http';
import { spawn } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { statSync, writeFileSync, rmSync, mkdtempSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { toolUseText } from './workbench.js';
import { VOICES_DIR, listVoices, saveVoiceFile, deleteVoice, speakWith, installPiper } from './voices.mjs';
import { blenderCall, startBlender, installBlender } from './blender.mjs';

let PORT = Number(process.env.MOSAIC_PORT) || 4317;
let TOKEN = process.env.MOSAIC_TOKEN || randomBytes(18).toString('base64url');
let WORKDIR = process.env.MOSAIC_WORKDIR || process.cwd();
let STATIC = null; // the desktop app also serves Mosaic's own files from here
let PRIVACY = null; // the desktop app's own stored data ({ wipe }); the plain bridge has none
let UPDATE = null; // the desktop app's updater ({ status, check, install }); the plain bridge has none
let COMPUTER = null; // the desktop app's computer control ({ act, end }); the plain bridge has none
const APP_FILES = { '/': 'index.html', '/index.html': 'index.html', '/app.js': 'app.js', '/providers.js': 'providers.js', '/markdown.js': 'markdown.js', '/style.css': 'style.css', '/voice.js': 'voice.js', '/team.js': 'team.js', '/plugins.js': 'plugins.js', '/extras.js': 'extras.js', '/computer.mjs': 'computer.mjs', '/computer-loop.js': 'computer-loop.js', '/workbench.js': 'workbench.js', '/widgets.js': 'widgets.js', '/organize.js': 'organize.js', '/sounds.js': 'sounds.js', '/models.js': 'models.js', ...Object.fromEntries(['PRIVACY', 'TERMS', 'THIRD-PARTIES', 'DATA-PROCESSING'].map(n => [`/legal/${n}.md`, `legal/${n}.md`])) };
const TYPES = { md: 'text/markdown', html: 'text/html', js: 'text/javascript', mjs: 'text/javascript', css: 'text/css' };

// Model name in Mosaic: "claude", "claude:opus", "codex", "codex:gpt-5", "gemini", "gemini:gemini-2.5-pro".
// The prompt goes in on stdin, so long chats never hit command-line length limits.
export const AGENTS = {
// Permissions, as in Claude Code: default (ask = refuse, nobody can answer) · acceptEdits · plan · bypassPermissions.
  claude: { cmd: 'claude', args: (m, p) => ['-p', '--output-format', 'stream-json', '--verbose', ...(m ? ['--model', m] : []), ...(p ? ['--permission-mode', p] : [])], parse: 'claude' },
  codex:  { cmd: 'codex',  args: (m, p) => ['exec', '--skip-git-repo-check', ...(p === 'acceptEdits' || p === 'bypassPermissions' ? ['--full-auto'] : []), ...(m ? ['-m', m] : []), '-'], parse: 'text' },
  gemini: { cmd: 'gemini', args: (m, p) => [...(m ? ['-m', m] : []), ...(p === 'bypassPermissions' ? ['--yolo'] : p === 'acceptEdits' ? ['--approval-mode', 'auto_edit'] : [])], parse: 'text' },
};
export const PERMISSIONS = ['default', 'acceptEdits', 'plan', 'bypassPermissions'];

// Optional per-chat settings Mosaic sends along: permission mode and the folder the agent works in.
export function parseOptions(j) {
  const p = j.permission_mode || 'default';
  if (!PERMISSIONS.includes(p)) throw new Error(`Unknown permission mode "${p}".`);
  let cwd = WORKDIR;
  if (j.cwd) {
    let ok = false; try { ok = statSync(j.cwd).isDirectory(); } catch {}
    if (!ok) throw new Error(`Working folder not found: ${j.cwd}`);
    cwd = j.cwd;
  }
  return { perm: p === 'default' ? '' : p, cwd };
}

// shortcut: the whole chat is re-sent as one prompt each turn (no CLI session resume); fine for chats, upgrade if turns get very long.
export function toPrompt(messages) {
  const sys = messages.filter(m => m.role === 'system').map(m => m.content).join('\n\n');
  const turns = messages.filter(m => m.role !== 'system');
  if (turns.length === 1 && !sys) return turns[0].content;
  return [sys && `Instructions:\n${sys}`,
    'Conversation so far (answer the last User message):',
    ...turns.map(m => `${m.role === 'assistant' ? 'Assistant' : 'User'}: ${m.content}`)].filter(Boolean).join('\n\n');
}

export function parseModel(name) {
  const [agent, ...rest] = String(name || '').split(':');
  const model = rest.join(':');
  if (!AGENTS[agent]) throw new Error(`Unknown model "${name}". Use one of: ${Object.keys(AGENTS).join(', ')} (optionally "name:model").`);
  if (model && !/^[\w.\-/]+$/.test(model)) throw new Error('Model names may only contain letters, digits, . - _ /');
  return { agent, model };
}

// Turn one stdout line from `claude --output-format stream-json` into text (or an error).
export function claudeLine(line) {
  let o; try { o = JSON.parse(line); } catch { return {}; }
  if (o.type === 'assistant') return { text: (o.message?.content || []).map(b => b.type === 'text' ? b.text : b.type === 'tool_use' ? toolUseText(b) : '').join('') };
  if (o.type === 'result' && o.is_error) return { error: o.result || o.subtype || 'Claude Code failed' };
  return {};
}

function okToken(req) {
  const got = Buffer.from((req.headers.authorization || '').replace(/^Bearer\s+/i, ''));
  const want = Buffer.from(TOKEN);
  return got.length === want.length && timingSafeEqual(got, want);
}

function handle(req, res) {
  // Only answer to localhost names: stops other websites reaching this via DNS rebinding.
  if (!/^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host || '')) { res.writeHead(403); return res.end(); }
  res.setHeader('access-control-allow-origin', req.headers.origin || '*');
  res.setHeader('access-control-allow-headers', 'authorization, content-type');
  res.setHeader('access-control-allow-methods', 'GET, POST, OPTIONS');
  if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  const file = STATIC && req.method === 'GET' && APP_FILES[new URL(req.url, 'http://x').pathname];
  if (file) {
    return readFile(join(STATIC, file)).then(b => { res.writeHead(200, { 'content-type': TYPES[file.split('.').pop()] + '; charset=utf-8' }); res.end(b); },
      () => { res.writeHead(404); res.end(); });
  }
  const fail = (code, message) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: { message } })); };
  if (!okToken(req)) return fail(401, 'Wrong or missing bridge key. Copy the key the bridge printed into Mosaic → Settings → Providers → My subscriptions.');
  const path = new URL(req.url, 'http://x').pathname;
  if (req.method === 'GET' && path === '/v1/models') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ data: Object.keys(AGENTS).map(id => ({ id })) }));
  }
  if (req.method === 'POST' && path === '/v1/computer') return computerRoute(req, res, fail);
  if (req.method === 'POST' && path.startsWith('/v1/blender')) return blenderRoute(req, res, fail, path);
  if (req.method === 'POST' && path.startsWith('/v1/voices')) return voicesRoute(req, res, fail, path);
  if (req.method === 'POST' && path === '/v1/privacy/delete') { // "Delete all my data": imported voices and the app's web storage
    return (async () => {
      try { rmSync(VOICES_DIR, { recursive: true, force: true }); await PRIVACY?.wipe(); res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}'); }
      catch (e) { fail(500, e.message); }
    })();
  }
  if (req.method === 'POST' && path === '/v1/update') {
    if (!UPDATE) return fail(404, 'Updates come with the Mosaic desktop app.');
    let body = ''; req.on('data', d => { body += d; if (body.length > 1e4) req.destroy(); });
    return req.on('end', () => {
      let action; try { ({ action } = JSON.parse(body || '{}')); } catch { return fail(400, 'Bad request'); }
      if (action === 'install') UPDATE.install(); else if (action === 'check') UPDATE.check();
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(UPDATE.status()));
    });
  }
  if (req.method !== 'POST' || path !== '/v1/chat/completions') return fail(404, 'Not found');

  let body = '';
  req.on('data', d => { body += d; if (body.length > 20e6) req.destroy(); });
  req.on('end', () => {
    let agent, model, prompt, perm, cwd, cu = null;
    try {
      const j = JSON.parse(body);
      ({ agent, model } = parseModel(j.model));
      ({ perm, cwd } = parseOptions(j));
      prompt = toPrompt(j.messages || []);
      if (j.computer) cu = computerMcp(agent, j.computer_mode, req.headers.host);
    } catch (e) { return fail(400, e.message); }
    const a = AGENTS[agent];
    const child = spawn(a.cmd, [...a.args(model, perm), ...(cu ? cu.args : [])], { cwd, shell: process.platform === 'win32', stdio: ['pipe', 'pipe', 'pipe'] });
    let started = false, stderr = '', buf = '', sent = false;
    const start = () => { if (!started) { started = true; res.writeHead(200, { 'content-type': 'text/event-stream', 'cache-control': 'no-cache' }); } };
    const send = o => { start(); res.write(`data: ${JSON.stringify(o)}\n\n`); };
    const text = t => { if (t) { sent = true; send({ choices: [{ delta: { content: t } }] }); } };
    child.on('error', e => {
      const msg = e.code === 'ENOENT' ? `"${a.cmd}" is not installed or not on PATH. Install it and sign in once in a terminal, then try again.` : e.message;
      started ? send({ error: { message: msg } }) : fail(500, msg);
      if (started) res.end();
    });
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', d => {
      if (a.parse === 'text') return text(d);
      buf += d;
      const lines = buf.split('\n'); buf = lines.pop();
      for (const l of lines) { const r = claudeLine(l); if (r.error) send({ error: { message: r.error } }); else text(r.text && (sent ? '\n\n' : '') + r.text); }
    });
    child.stderr.on('data', d => { stderr = (stderr + d).slice(-4000); });
    child.on('close', code => {
      if (cu) cu.done();
      if (res.writableEnded) return;
      if (code && !sent) {
        const msg = `${a.cmd} exited with code ${code}. ${stderr.trim() || 'Is it signed in? Run it once in a terminal.'}`;
        return started ? (send({ error: { message: msg } }), res.end()) : fail(500, msg);
      }
      start(); res.end('data: [DONE]\n\n');
    });
    res.on('close', () => { if (child.exitCode === null) child.kill(); }); // Stop in Mosaic ends the CLI
    child.stdin.end(prompt);
  });
}

// Chats that may control the computer: Claude Code gets Mosaic's MCP server (computer-mcp.mjs) for this one run.
// The config (it holds the bridge key) goes in a private temp file, not on the command line where other users could see it.
const MCP_SCRIPT = join(dirname(fileURLToPath(import.meta.url)), 'computer-mcp.mjs').replace('app.asar', 'app.asar.unpacked');
export function computerMcp(agent, mode, host) {
  if (!COMPUTER) throw new Error('Computer control needs the Mosaic desktop app.');
  if (agent !== 'claude') throw new Error('With subscriptions, only Claude Code ("claude") can control the computer. For GPT, use an OpenAI API key.');
  const dir = mkdtempSync(join(tmpdir(), 'mosaic-'));
  const file = join(dir, 'mcp.json');
  const env = { ELECTRON_RUN_AS_NODE: '1', MOSAIC_CU_URL: `http://${host}/v1/computer`, MOSAIC_CU_TOKEN: TOKEN, MOSAIC_CU_MODE: mode === 'auto' ? 'auto' : 'ask' };
  writeFileSync(file, JSON.stringify({ mcpServers: { 'mosaic-computer': { command: process.execPath, args: [MCP_SCRIPT], env } } }), { mode: 0o600 });
  return {
    args: ['--mcp-config', file, '--allowedTools', 'mcp__mosaic-computer__computer'],
    done() { rmSync(dir, { recursive: true, force: true }); COMPUTER.end(); },
  };
}

function computerRoute(req, res, fail) {
  if (!COMPUTER) return fail(404, 'Computer control needs the Mosaic desktop app.');
  let body = '';
  req.on('data', d => { body += d; if (body.length > 1e6) req.destroy(); });
  req.on('end', async () => {
    try {
      const { name, input, mode } = JSON.parse(body);
      const out = name === 'end' ? (COMPUTER.end(), { text: 'OK' }) : await COMPUTER.act(name, input || {}, mode);
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(out));
    } catch (e) { fail(400, e.message); }
  });
}

// Blender: /v1/blender passes {action, code} to the add-on; /start opens Blender, /install installs it.
function blenderRoute(req, res, fail, path) {
  let body = '';
  req.on('data', d => { body += d; if (body.length > 5e6) req.destroy(); });
  req.on('end', async () => {
    try {
      const out = path === '/v1/blender/start' ? await startBlender()
        : path === '/v1/blender/install' ? await installBlender()
        : path === '/v1/blender' ? await blenderCall(JSON.parse(body || '{}'))
        : null;
      if (!out) return fail(404, 'Not found');
      res.writeHead(200, { 'content-type': 'application/json' });
      res.end(JSON.stringify(out));
    } catch (e) { fail(503, e.message); }
  });
}

// Downloaded voices: list, import one file (raw body, ?file=name), delete, speak (returns a WAV), install Piper.
function voicesRoute(req, res, fail, path) {
  const chunks = []; let size = 0;
  req.on('data', d => { size += d.length; if (size > 400e6) return req.destroy(); chunks.push(d); });
  req.on('end', async () => {
    try {
      const raw = Buffer.concat(chunks), j = () => JSON.parse(raw.toString('utf8') || '{}');
      if (path === '/v1/voices/speak') {
        const { name, text, speed, speaker } = j();
        const wav = await speakWith(name, text, { speed, speaker });
        res.writeHead(200, { 'content-type': 'audio/wav' }); return res.end(wav);
      }
      const out = path === '/v1/voices' ? { voices: listVoices() }
        : path === '/v1/voices/import' ? saveVoiceFile(new URL(req.url, 'http://x').searchParams.get('file'), raw)
        : path === '/v1/voices/delete' ? (deleteVoice(j().name), { ok: true })
        : path === '/v1/voices/install' ? await installPiper()
        : null;
      if (!out) return fail(404, 'Not found');
      res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(out));
    } catch (e) { fail(400, e.message); }
  });
}

export function startBridge({ port, token, workdir, staticDir, computer, update, privacy } = {}) {
  if (privacy) PRIVACY = privacy;
  if (computer) COMPUTER = computer;
  if (update) UPDATE = update;
  if (port) PORT = port;
  if (token) TOKEN = token;
  if (workdir) WORKDIR = workdir;
  if (staticDir) STATIC = staticDir;
  return new Promise((ok, bad) => { const srv = http.createServer(handle); srv.on('error', bad); srv.listen(PORT, '127.0.0.1', () => ok(srv)); });
}

if (process.argv[1]?.endsWith('bridge.mjs')) {
  startBridge().then(() => {
    console.log(`Mosaic bridge on http://localhost:${PORT}/v1  (agents work in ${WORKDIR})`);
    console.log(`Bridge key (paste into Mosaic → Settings → Providers → My subscriptions):\n\n  ${TOKEN}\n`);
    console.log(`Models: ${Object.keys(AGENTS).join(', ')}   e.g. "claude", "claude:opus", "codex", "gemini"`);
  });
}
