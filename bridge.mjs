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

const PORT = Number(process.env.MOSAIC_PORT) || 4317;
const TOKEN = process.env.MOSAIC_TOKEN || randomBytes(18).toString('base64url');
const WORKDIR = process.env.MOSAIC_WORKDIR || process.cwd();

// Model name in Mosaic: "claude", "claude:opus", "codex", "codex:gpt-5", "gemini", "gemini:gemini-2.5-pro".
// The prompt goes in on stdin, so long chats never hit command-line length limits.
export const AGENTS = {
  claude: { cmd: 'claude', args: m => ['-p', '--output-format', 'stream-json', '--verbose', ...(m ? ['--model', m] : [])], parse: 'claude' },
  codex:  { cmd: 'codex',  args: m => ['exec', '--skip-git-repo-check', ...(m ? ['-m', m] : []), '-'], parse: 'text' },
  gemini: { cmd: 'gemini', args: m => (m ? ['-m', m] : []), parse: 'text' },
};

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
  if (o.type === 'assistant') return { text: (o.message?.content || []).filter(b => b.type === 'text').map(b => b.text).join('') };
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
  const fail = (code, message) => { res.writeHead(code, { 'content-type': 'application/json' }); res.end(JSON.stringify({ error: { message } })); };
  if (!okToken(req)) return fail(401, 'Wrong or missing bridge key. Copy the key the bridge printed into Mosaic → Settings → Providers → My subscriptions.');
  const path = new URL(req.url, 'http://x').pathname;
  if (req.method === 'GET' && path === '/v1/models') {
    res.writeHead(200, { 'content-type': 'application/json' });
    return res.end(JSON.stringify({ data: Object.keys(AGENTS).map(id => ({ id })) }));
  }
  if (req.method !== 'POST' || path !== '/v1/chat/completions') return fail(404, 'Not found');

  let body = '';
  req.on('data', d => { body += d; if (body.length > 20e6) req.destroy(); });
  req.on('end', () => {
    let agent, model, prompt;
    try {
      const j = JSON.parse(body);
      ({ agent, model } = parseModel(j.model));
      prompt = toPrompt(j.messages || []);
    } catch (e) { return fail(400, e.message); }
    const a = AGENTS[agent];
    const child = spawn(a.cmd, a.args(model), { cwd: WORKDIR, shell: process.platform === 'win32', stdio: ['pipe', 'pipe', 'pipe'] });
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

if (process.argv[1]?.endsWith('bridge.mjs')) {
  http.createServer(handle).listen(PORT, '127.0.0.1', () => {
    console.log(`Mosaic bridge on http://localhost:${PORT}/v1  (agents work in ${WORKDIR})`);
    console.log(`Bridge key (paste into Mosaic → Settings → Providers → My subscriptions):\n\n  ${TOKEN}\n`);
    console.log(`Models: ${Object.keys(AGENTS).join(', ')}   e.g. "claude", "claude:opus", "codex", "gemini"`);
  });
}
