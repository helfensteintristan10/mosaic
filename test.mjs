// Run: node test.mjs
import assert from 'node:assert/strict';
import { parseSSE, extractDelta, extractError, buildRequest } from './providers.js';
import { md } from './markdown.js';
import { applyDictionary, cleanupPrompt, transcribeRequest } from './voice.js';
import { teamPrompt, parseAgentMessages, parseSpawns } from './team.js';
import { parseWhen, speakable, monthKey, goalsPrompt, parseGoalsDone } from './extras.js';
import { CATALOG, validatePlugin, parseSkillMd, toSkillMd, safeCss, skillsPrompt, parseSkillRequest } from './plugins.js';
import { fitSize, parseKeys, fromOpenAI, describe, createComputer } from './computer.mjs';
import { anthropicComputerTurn, openaiComputerTurn, bridgeComputer } from './computer-loop.js';
import { callTool, TOOL } from './computer-mcp.mjs';
import { toPrompt, parseModel, claudeLine, parseOptions, AGENTS } from './bridge.mjs';
import { codeBlocks, blenderBlocks, toolUseText } from './workbench.js';
import { readFileSync } from 'node:fs';
import { versionOf, newerModel } from './models.js';
import { voiceFile, listVoices, saveVoiceFile, deleteVoice } from './voices.mjs';
import { groupCards, topicOf, layoutGroups } from './organize.js';
import { findBlender, installCommand, blenderCall } from './blender.mjs';

// SSE: complete lines become payloads, the partial tail is kept
let r = parseSSE('data: {"a":1}\n\ndata: [DONE]\ndata: {"b"');
assert.deepEqual(r.data, ['{"a":1}', '[DONE]']);
assert.equal(r.rest, 'data: {"b"');
assert.deepEqual(parseSSE('event: x\r\ndata: 1\r\n').data, ['1']);

// deltas per wire format
assert.equal(extractDelta('openai', { choices: [{ delta: { content: 'hi' } }] }), 'hi');
assert.equal(extractDelta('openai', { choices: [{ delta: {} }] }), '');
assert.equal(extractDelta('anthropic', { type: 'content_block_delta', delta: { type: 'text_delta', text: 'yo' } }), 'yo');
assert.equal(extractDelta('anthropic', { type: 'message_start' }), '');
assert.equal(extractDelta('google', { candidates: [{ content: { parts: [{ text: 'a' }, { text: 'b' }] } }] }), 'ab');
assert.equal(extractError({ error: { message: 'bad key' } }), 'bad key');
assert.equal(extractError({ type: 'ping' }), '');

// request shapes
const msgs = [{ role: 'user', content: 'hello' }, { role: 'assistant', content: 'hi' }];
let q = buildRequest('openai', { base: 'https://x/v1', key: 'k', model: 'm', messages: msgs, system: 'S', temperature: '0.5' });
assert.equal(q.url, 'https://x/v1/chat/completions');
assert.equal(q.init.headers.authorization, 'Bearer k');
let b = JSON.parse(q.init.body);
assert.equal(b.messages[0].role, 'system'); assert.equal(b.temperature, 0.5); assert.equal(b.stream, true);
q = buildRequest('openai', { base: 'http://localhost:11434/v1', key: '', model: 'm', messages: msgs, temperature: '' });
assert.equal(q.init.headers.authorization, undefined);
assert.equal(JSON.parse(q.init.body).temperature, undefined);
q = buildRequest('anthropic', { base: 'https://a/v1', key: 'k', model: 'claude', messages: msgs, system: 'S' });
b = JSON.parse(q.init.body);
assert.equal(q.url, 'https://a/v1/messages'); assert.equal(b.system, 'S'); assert.equal(b.max_tokens, 8192);
assert.equal(q.init.headers['anthropic-dangerous-direct-browser-access'], 'true');
q = buildRequest('google', { base: 'https://g/v1beta', key: 'k', model: 'gemini-x', messages: msgs, system: 'S' });
b = JSON.parse(q.init.body);
assert.match(q.url, /models\/gemini-x:streamGenerateContent\?alt=sse$/);
assert.equal(b.contents[1].role, 'model'); assert.equal(b.systemInstruction.parts[0].text, 'S');

// markdown escapes untrusted model output
assert.ok(!md('<img src=x onerror=alert(1)>').includes('<img'));
assert.ok(!md('[x](javascript:alert(1))').includes('href'));
assert.ok(md('[x](https://a.b)').includes('href="https://a.b"'));
assert.ok(md('```html\n<b>hi</b>\n```').includes('data-lang="html"><code>&lt;b&gt;hi&lt;/b&gt;</code>'));
assert.ok(md('**b** and `c`').includes('<strong>b</strong>'));
assert.ok(md('- a\n- b').startsWith('<ul><li>a</li><li>b</li></ul>'));
assert.ok(md('"q" & \'s\'').includes('&quot;q&quot; &amp; &#39;s&#39;'));

// bridge
assert.equal(toPrompt([{ role: 'user', content: 'hi' }]), 'hi');
const pr = toPrompt([{ role: 'system', content: 'Be brief' }, ...msgs, { role: 'user', content: 'next' }]);
assert.ok(pr.startsWith('Instructions:\nBe brief') && pr.includes('Assistant: hi') && pr.endsWith('User: next'));
assert.deepEqual(parseModel('claude'), { agent: 'claude', model: '' });
assert.deepEqual(parseModel('claude:opus'), { agent: 'claude', model: 'opus' });
assert.throws(() => parseModel('gpt'), /Unknown model/);
assert.throws(() => parseModel('codex:x; rm -rf /'), /only contain/);
assert.equal(claudeLine('{"type":"assistant","message":{"content":[{"type":"text","text":"yo"},{"type":"tool_use"}]}}').text, 'yo');
assert.equal(claudeLine('{"type":"result","is_error":true,"result":"not logged in"}').error, 'not logged in');
assert.deepEqual(claudeLine('not json'), {});

assert.deepEqual(parseOptions({ permission_mode: 'acceptEdits', cwd: '.' }), { perm: 'acceptEdits', cwd: '.' });
assert.equal(parseOptions({}).perm, '');
assert.throws(() => parseOptions({ permission_mode: 'rm -rf' }), /Unknown permission/);
assert.throws(() => parseOptions({ cwd: '/no/such/dir' }), /not found/);
assert.deepEqual(AGENTS.claude.args('opus', 'acceptEdits').slice(-4), ['--model', 'opus', '--permission-mode', 'acceptEdits']);
assert.ok(AGENTS.codex.args('', 'bypassPermissions').includes('--full-auto'));
// extras reach the bridge but never the real APIs' wire format unless given
assert.equal(JSON.parse(buildRequest('openai', { base: 'b', model: 'm', messages: msgs, extra: { cwd: '/x' } }).init.body).cwd, '/x');
assert.equal(JSON.parse(buildRequest('openai', { base: 'b', model: 'm', messages: msgs }).init.body).cwd, undefined);

// voice
assert.equal(applyDictionary('I use mosaik and Mosaik daily, not mosaiks', 'mosaik => Mosaic\nbad line'), 'I use Mosaic and Mosaic daily, not mosaiks');
assert.equal(applyDictionary('C. plus', 'c. => C#'), 'C# plus');
assert.ok(cleanupPrompt('um hi', 'gpt => GPT').includes('Preferred spellings: GPT') && cleanupPrompt('um hi', '').endsWith('Text:\num hi'));
const audio = new Blob(['abc'], { type: 'audio/webm;codecs=opus' });
let tr = await transcribeRequest({ id: 'groq', kind: 'openai', base: 'https://g/v1', key: 'k' }, audio, '', 'de');
assert.equal(tr.url, 'https://g/v1/audio/transcriptions');
assert.equal(tr.init.body.get('model'), 'whisper-large-v3-turbo'); assert.equal(tr.init.body.get('language'), 'de');
assert.equal(tr.init.body.get('file').name, 'speech.webm');
tr = await transcribeRequest({ id: 'google', kind: 'google', base: 'https://gg', key: 'k' }, audio, 'gem', '');
assert.equal(JSON.parse(tr.init.body).contents[0].parts[1].inline_data.data, btoa('abc'));
await assert.rejects(transcribeRequest({ kind: 'google', base: 'x' }, audio, '', ''), /Gemini model/);
await assert.rejects(transcribeRequest({ kind: 'anthropic', label: 'Claude' }, audio, '', ''), /can't transcribe/);

// agents talking
assert.ok(teamPrompt('Writer', [{ title: 'Reviewer', label: 'Claude' }]).includes('- Reviewer (Claude)'));
assert.deepEqual(parseAgentMessages('Draft done.\n@@reviewer: please check\nline two\n@@Nobody: x\n@@Reviewer: and this', ['Reviewer', 'Coder']),
  [{ to: 'Reviewer', text: 'please check\nline two\n\nand this', task: false }]);
assert.deepEqual(parseAgentMessages('@@task Coder: build it\n@@Coder: fyi', ['Coder']),
  [{ to: 'Coder', text: 'build it', task: true }, { to: 'Coder', text: 'fyi', task: false }]);
assert.ok(teamPrompt('A', [{ title: 'B', label: 'x' }]).includes('@@task Agent name:'));
assert.deepEqual(parseAgentMessages('no messages here', ['Reviewer']), []);
assert.deepEqual(parseAgentMessages('@@Reviewer:', ['Reviewer']), []);

// skills & plugins
let sk = parseSkillMd('---\nname: PDF Tools\ndescription: "Work with PDF files"\n---\n\n# Steps\nDo it.', 'x');
assert.deepEqual(sk, { name: 'pdf-tools', description: 'Work with PDF files', text: '# Steps\nDo it.' });
assert.deepEqual(parseSkillMd('Just text', 'My Skill'), { name: 'my-skill', description: '', text: 'Just text' });
assert.deepEqual(parseSkillMd(toSkillMd(sk), 'y'), sk);
assert.equal(safeCss('@import url(x.css); a{background:url( https://evil/?k=1 )}'), ' a{background:none}');
assert.throws(() => validatePlugin([]), /JSON object/);
assert.throws(() => validatePlugin({ description: 'no name' }), /no "name"/);
const vp = validatePlugin({ name: 'My Kit', skills: [{ name: 'Do X', text: 'x' }, { name: 'empty' }, 'junk'], agents: [{ name: 'A' }], cards: [{ title: 'c' }], css: 'b{background:url(x)}', script: 'alert(1)' });
assert.equal(vp.id, 'my-kit'); assert.equal(vp.skills.length, 1); assert.equal(vp.skills[0].name, 'do-x'); assert.equal(vp.skills[0].auto, true);
assert.equal(vp.agents[0].title, 'A'); assert.equal(vp.cards.length, 0); assert.equal(vp.css, 'b{background:none}'); assert.equal(vp.script, undefined);
for (const c of CATALOG) assert.doesNotThrow(() => validatePlugin(c), c.name);
assert.equal(skillsPrompt([]), '');
assert.ok(skillsPrompt([{ name: 'summarize', description: 'Sum up' }]).includes('- summarize: Sum up'));
assert.equal(parseSkillRequest('@@skill summarize', ['summarize']), 'summarize');
assert.equal(parseSkillRequest('Sure!\n@@skill  SUMMARIZE \n', ['summarize']), 'summarize');
assert.equal(parseSkillRequest('@@skill hack', ['summarize']), null);
assert.equal(parseSkillRequest('use @@skill summarize inline', ['summarize']), null);

// lead agent creates agents
assert.deepEqual(parseSpawns('Plan:\n@@new Tester: You write tests.\nBe strict.\n@@task Tester: test login'), [{ title: 'Tester', system: 'You write tests.\nBe strict.' }]);
assert.deepEqual(parseAgentMessages('@@new Tester: role\n@@task Tester: go', ['Tester']), [{ to: 'Tester', text: 'go', task: true }]);
assert.ok(teamPrompt('Lead', []).includes('(none yet)') && teamPrompt('Lead', []).includes('@@new'));

// send later
const base = new Date(2026, 11, 14, 10, 0, 0).getTime();
assert.equal(parseWhen('30', base), base + 30 * 60000);
assert.equal(parseWhen('30m', base), base + 30 * 60000);
assert.equal(parseWhen('2h', base), base + 120 * 60000);
assert.equal(parseWhen('1h 30m', base), base + 90 * 60000);
assert.equal(parseWhen('14:30', base), new Date(2026, 11, 14, 14, 30).getTime());
assert.equal(parseWhen('9:15', base), new Date(2026, 11, 15, 9, 15).getTime()); // already past today → tomorrow
assert.equal(parseWhen('25:00', base), null); assert.equal(parseWhen('soon', base), null); assert.equal(parseWhen('', base), null);

// read aloud
assert.equal(speakable('# Hi\n**Bold** and `x` see [docs](https://a.b)\n```js\ncode()\n```\n- item'), 'Hi Bold and x see docs (code) item');

// computer control: screenshot size, keys, OpenAI translation
assert.deepEqual(fitSize(1280, 720), { width: 1280, height: 720 });
assert.deepEqual(fitSize(2560, 1440), { width: 1430, height: 804 });
assert.deepEqual(parseKeys('ctrl+s', 'linux'), { key: 's', mods: ['control'] });
assert.deepEqual(parseKeys('Return', 'linux'), { key: 'enter', mods: [] });
assert.deepEqual(parseKeys('super+Page_Down', 'darwin'), { key: 'pagedown', mods: ['cmd'] });
assert.deepEqual(parseKeys('super', 'win32'), { key: 'win', mods: [] });
assert.deepEqual(parseKeys('A', 'linux'), { key: 'a', mods: ['shift'] });
assert.throws(() => parseKeys('ctrl+Bogus'), /Unknown key/);
assert.deepEqual(fromOpenAI({ type: 'click', button: 'right', x: 5, y: 6 }), ['right_click', { coordinate: [5, 6] }]);
assert.deepEqual(fromOpenAI({ type: 'keypress', keys: ['CTRL', 'S'] }), ['key', { text: 'CTRL+S' }]);
assert.deepEqual(fromOpenAI({ type: 'scroll', x: 1, y: 2, scroll_x: 0, scroll_y: -300 }), ['scroll', { coordinate: [1, 2], scroll_direction: 'up', scroll_amount: 3 }]);
assert.deepEqual(fromOpenAI({ type: 'drag', path: [{ x: 1, y: 2 }, { x: 3, y: 4 }, { x: 5, y: 6 }] }), ['left_click_drag', { start_coordinate: [1, 2], coordinate: [5, 6] }]);
assert.equal(describe('type', { text: 'hi' }), 'Type “hi”');

// the executor: scales coordinates from screenshot to screen, asks first, Stop sticks until reset
const calls = [], asked = [];
let answerWith = 'allow';
const fake = createComputer({
  size: () => ({ width: 2560, height: 1440 }),
  capture: async (w, h, crop) => ({ data: 'IMG', width: w, height: h, crop }),
  nut: new Proxy({}, { get: (_, k) => (...a) => { calls.push([k, ...a]); return k === 'getMousePos' ? { x: 1280, y: 720 } : undefined; } }),
  approve: async text => { asked.push(text); return answerWith; },
});
assert.deepEqual((await fake.act('screenshot')).image, { data: 'IMG', width: 1430, height: 804, crop: undefined });
await fake.act('left_click', { coordinate: [715, 402], text: 'shift' });
assert.deepEqual(calls.splice(0), [['moveMouse', 1280, 720], ['keyToggle', 'shift', 'down'], ['mouseClick', 'left', false], ['keyToggle', 'shift', 'up']]);
assert.deepEqual(asked.splice(0), ['Click at 715, 402 holding shift']);
assert.equal((await fake.act('cursor_position')).text, 'X=715, Y=402');
await assert.rejects(fake.act('left_click', { coordinate: [5000, 1] }), /outside/);
const z = await fake.act('zoom', { region: [0, 0, 715, 402] });
assert.deepEqual([z.image.width, z.image.height, z.image.crop.width], [1430, 804, 0.5]);
answerWith = 'all';
await fake.act('type', { text: 'hello' });
await fake.act('key', { text: 'ctrl+a' });
assert.equal(asked.length, 1); // "Allow all" stops the asking
fake.reset(); answerWith = 'stop'; calls.length = 0;
await assert.rejects(fake.act('type', { text: 'x' }), /Stopped by the user/);
await assert.rejects(fake.act('screenshot'), /Stopped by the user/);
assert.equal(calls.length, 0);
fake.reset();
await fake.act('scroll', { scroll_direction: 'down', scroll_amount: 2 }, 'auto');
assert.deepEqual(calls.pop(), ['scrollMouse', 0, -2]);

// Claude loop: batch runs in order, stops at the first failure, every call answered with toolset_name
const reqs = [];
const replies = [
  { stop_reason: 'tool_use', content: [{ type: 'text', text: 'Looking.' }, { type: 'tool_use', id: 't1', name: 'screenshot', toolset_name: 'computer', input: {} },
    { type: 'tool_use', id: 't2', name: 'left_click', toolset_name: 'computer', input: { coordinate: [1, 1] } }, { type: 'tool_use', id: 't3', name: 'type', toolset_name: 'computer', input: { text: 'x' } }] },
  { stop_reason: 'end_turn', content: [{ type: 'text', text: 'Done.' }] },
];
const fetchA = async (url, init) => { reqs.push([url, JSON.parse(init.body), init.headers]); return { ok: true, json: async () => replies.shift() }; };
const logs = [];
await anthropicComputerTurn({ base: 'https://api', key: 'k', model: 'claude-opus-5-5', messages: [{ role: 'user', content: 'go' }], computer: {
  act: async (n) => { if (n === 'left_click') throw new Error('missed'); return { image: { data: 'B64' } }; } }, log: t => logs.push(t), fetchFn: fetchA });
assert.deepEqual(reqs[0][1].tools, [{ type: 'computer_toolset_20260801' }]);
assert.equal(reqs[0][1].fallbacks, 'default');
assert.equal(reqs[0][2]['anthropic-beta'], 'server-side-fallback-2026-07-01');
const res = reqs[1][1].messages[2].content;
assert.deepEqual(res.map(r => [r.tool_use_id, r.toolset_name, !!r.is_error]), [['t1', 'computer', false], ['t2', 'computer', true], ['t3', 'computer', true]]);
assert.equal(res[0].content[0].source.data, 'B64');
assert.match(res[2].content, /Not executed/);
assert.deepEqual(logs, ['Looking.', '🖱 Click at 1, 1', 'Done.']);

// GPT loop: runs the actions, sends a screenshot back with previous_response_id
const oreqs = [], oreplies = [
  { id: 'r1', output: [{ type: 'computer_call', call_id: 'c1', actions: [{ type: 'click', button: 'left', x: 3, y: 4 }, { type: 'type', text: 'hi' }] }] },
  { id: 'r2', output: [{ type: 'message', content: [{ type: 'output_text', text: 'All set.' }] }] },
];
const did = [];
await openaiComputerTurn({ base: 'https://o', key: 'k', model: 'm', messages: [{ role: 'user', content: 'go' }], computer: { act: async (n, i) => { did.push(n); return n === 'screenshot' ? { image: { data: 'S' } } : { text: 'OK' }; } },
  log: () => {}, fetchFn: async (u, init) => { oreqs.push(JSON.parse(init.body)); return { ok: true, json: async () => oreplies.shift() }; } });
assert.deepEqual(did, ['left_click', 'type', 'screenshot']);
assert.equal(oreqs[1].previous_response_id, 'r1');
assert.equal(oreqs[1].input[0].output.image_url, 'data:image/jpeg;base64,S');
assert.deepEqual(oreqs[0].tools, [{ type: 'computer' }]);

// MCP server: forwards to the app and returns the image the MCP way
assert.equal(TOOL.inputSchema.properties.action.enum.length, 17);
const mcpOut = await callTool({ action: 'screenshot' }, { MOSAIC_CU_URL: 'http://x/v1/computer', MOSAIC_CU_TOKEN: 't', MOSAIC_CU_MODE: 'auto' },
  async (u, init) => { assert.deepEqual(JSON.parse(init.body), { name: 'screenshot', input: {}, mode: 'auto' }); return { ok: true, json: async () => ({ image: { data: 'Q' } }) }; });
assert.deepEqual(mcpOut, { content: [{ type: 'image', data: 'Q', mimeType: 'image/jpeg' }] });
const bc = bridgeComputer('http://b/v1', 'k', 'ask', async () => ({ ok: false, status: 404, json: async () => ({ error: { message: 'Computer control needs the Mosaic desktop app.' } }) }));
await assert.rejects(bc.act('screenshot', {}), /desktop app/);

// GPT-6.3 Astra through the ChatGPT subscription (Codex)
assert.deepEqual(parseModel('codex:gpt-6.3-astra'), { agent: 'codex', model: 'gpt-6.3-astra' });
assert.deepEqual(AGENTS.codex.args('gpt-6.3-astra', ''), ['exec', '--skip-git-repo-check', '-m', 'gpt-6.3-astra', '-']);

// Code panel: fenced blocks, file names, a block still being written
assert.deepEqual(codeBlocks('x\n```js src/a.js\nlet a\n```\ny\n```py\nopen'), [
  { lang: 'js', file: 'src/a.js', code: 'let a', open: false }, { lang: 'py', file: '', code: 'open', open: true }]);
assert.deepEqual(codeBlocks('no code'), []);
// Blender: only finished, non-empty blender blocks run
assert.deepEqual(blenderBlocks('```blender\nimport bpy\n```\n```python\nx\n```\n```blender\n\n```\n```blender\nhalf').map(b => b.code), ['import bpy']);
// Claude Code's edits become code in the reply
assert.match(toolUseText({ name: 'Write', input: { file_path: '/p/app.py', content: 'print(1)' } }), /Wrote `\/p\/app.py`\n```python \/p\/app.py\nprint\(1\)\n```/);
assert.match(toolUseText({ name: 'Edit', input: { file_path: 'a.js', old_string: 'a', new_string: 'b' } }), /```diff a.js\n- a\n\+ b\n```/);
assert.match(toolUseText({ name: 'Bash', input: { command: 'npm test' } }), /```bash\nnpm test\n```/);
assert.equal(toolUseText({ name: 'Read', input: { file_path: 'a' } }), '');
assert.ok(!toolUseText({ name: 'Write', input: { file_path: 'a.md', content: 'x\n```\ny' } }).includes('x\n```\ny'), 'a fence inside a file does not end the block');
assert.match(claudeLine(JSON.stringify({ type: 'assistant', message: { content: [{ type: 'text', text: 'Done.' }, { type: 'tool_use', name: 'Bash', input: { command: 'ls' } }] } })).text, /^Done\.\n▶ Ran\n```bash\nls/);
// Finding Blender: newest Windows version wins (4.10 > 4.2), env override, PATH, nothing
{
  const win = { ProgramFiles: 'C:\\PF' };
  const files = new Set(['C:\\PF/Blender Foundation/Blender 4.2/blender.exe', 'C:\\PF/Blender Foundation/Blender 4.10/blender.exe'].map(p => p.replace(/\//g, '/')));
  const got = findBlender('win32', win, p => [...files].some(f => f.replace(/\\/g, '/') === p.replace(/\\/g, '/')), () => ['Blender 4.2', 'Blender 4.10'], () => false);
  assert.match(got, /Blender 4\.10/);
  assert.equal(findBlender('linux', { MOSAIC_BLENDER: '/x/blender' }, p => p === '/x/blender', () => [], () => false), '/x/blender');
  assert.equal(findBlender('linux', {}, () => false, () => [], () => true), 'blender');
  assert.equal(findBlender('darwin', {}, () => false, () => [], () => false), null);
}
assert.equal(installCommand('win32')[0], 'winget');
assert.ok(installCommand('win32')[1].includes('BlenderFoundation.Blender'));
assert.deepEqual(installCommand('darwin', () => true), ['brew', ['install', '--cask', 'blender']]);
assert.equal(installCommand('darwin', () => false), null);
assert.equal(installCommand('linux'), null);
await assert.rejects(blenderCall({ action: 'scene' }, async () => { throw new Error('ECONNREFUSED'); }), /not running/);
await assert.rejects(blenderCall({ action: 'scene' }, async () => ({ status: 403 })), /port/);

// Downloaded voices: only plain Piper file names, both files needed, delete removes both
assert.deepEqual(voiceFile('de_DE-thorsten-medium.onnx.json'), ['de_DE-thorsten-medium', '.onnx.json']);
for (const bad of ['../x.onnx', 'a/b.onnx', 'x.wav', '.onnx', 'x.onnx.exe', '..onnx']) assert.throws(() => voiceFile(bad), /not a Piper voice/, bad);
{
  const { mkdtempSync } = await import('node:fs'); const { tmpdir } = await import('node:os'); const { join } = await import('node:path');
  const dir = mkdtempSync(join(tmpdir(), 'voices-'));
  assert.equal(saveVoiceFile('v1.onnx', Buffer.alloc(2000), dir).ready, false);
  assert.deepEqual(listVoices(dir), []);
  assert.throws(() => saveVoiceFile('v1.onnx.json', Buffer.from('{oops'), dir), /not valid JSON/);
  assert.equal(saveVoiceFile('v1.onnx.json', Buffer.from('{"language":{"name_english":"German"},"num_speakers":3}'), dir).ready, true);
  assert.deepEqual(listVoices(dir), [{ name: 'v1', language: 'German', speakers: 3, quality: '' }]);
  deleteVoice('v1', dir); assert.deepEqual(listVoices(dir), []);
}

// Monthly goals
assert.equal(monthKey(new Date(2026, 0, 31)), '2026-01');
{
  const goals = [{ month: '2026-12', text: 'Launch  my Website', done: false }, { month: '2026-12', text: 'Read 2 books', done: true }, { month: '2027-01', text: 'Run 10k', done: false }];
  const p = goalsPrompt(goals, '2026-12');
  assert.match(p, /December 2026/); assert.match(p, /- \[ \] Launch  my Website/); assert.match(p, /- \[x\] Read 2 books/); assert.ok(!p.includes('Run 10k'));
  assert.equal(goalsPrompt(goals, '2026-11'), '');
  assert.deepEqual(parseGoalsDone('All set!\n@@goal done: launch my website\n@@goal done: Read 2 books\n@@goal done: run 10k ', goals).map(g => g.text), ['Launch  my Website', 'Run 10k']);
  assert.deepEqual(parseGoalsDone('I will write @@goal done: Launch my Website later', goals), []);
}

// Organize: known topics, unknown topics by shared words, arrows pull loose cards along, layout doesn't overlap
{
  const chat = (id, title, sys, msgs = [], extra = {}) => ({ id, type: 'chat', title, system: sys, messages: msgs.map((m, i) => ({ role: i % 2 ? 'assistant' : 'user', content: m })), w: 440, h: 560, x: 0, y: 0, ...extra });
  const cards = [
    chat('a', 'Claude Code', '', ['Fix the login bug in auth.js', '```js\nfunction login(){}\n```']),
    chat('b', 'GPT-6.3 Astra', '', ['Write unit tests for the API endpoint']),
    chat('d', 'Designer', 'You are a UI designer', ['Make a color palette and logo']),
    chat('e', 'Chat 5', '', ['Wähle Schriften und ein Layout für die Startseite']),
    chat('f', 'Artist', '', ['make a tree'], { blender: true }),
    chat('g', 'Chat 7', '', ['Rezept für Lasagne mit Spinat und Ricotta']),
    chat('h', 'Chat 8', '', ['Lasagne ohne Fleisch mit Ricotta']),
    chat('i', 'Chat 9', '', ['hi']),
    chat('j', 'Chat 10', '', ['ok']),
    { id: 'w', type: 'html', title: 'Weather · Zurich', code: '', w: 380, h: 260 },
  ];
  assert.equal(topicOf(cards[0]), 'Code'); assert.equal(topicOf(cards[3]), 'Design'); assert.equal(topicOf(cards[4]), '3D'); assert.equal(topicOf(cards[7]), null);
  const g = Object.fromEntries(groupCards(cards, [{ from: 'i', to: 'a' }]).map(x => [x.name, x.ids.join(',')]));
  assert.deepEqual(g, { Code: 'a,b,i', Design: 'd,e', Lasagne: 'g,h', '3D': 'f', Widgets: 'w', Other: 'j' });
  assert.equal(groupCards(cards).at(-1).name, 'Other');
  const { positions, labels } = layoutGroups(groupCards(cards), cards, { x: 100, y: 50 });
  assert.equal(positions.size, cards.length); assert.equal(labels.length, 6);
  const boxes = cards.map(c => ({ ...positions.get(c.id), w: c.w, h: c.h }));
  for (const a of boxes) for (const b of boxes) if (a !== b) assert.ok(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y, 'cards overlap');
  assert.ok(boxes.every(b => b.x >= 100 && b.y >= 50));
}

// The desktop app only serves files it knows: every module the app imports must be listed and packaged.
{
  const bridge = readFileSync('bridge.mjs', 'utf8'), files = JSON.parse(readFileSync('package.json', 'utf8')).build.files;
  const seen = new Set(), todo = ['app.js'];
  while (todo.length) { const f = todo.pop(); if (seen.has(f)) continue; seen.add(f); for (const m of readFileSync(f, 'utf8').matchAll(/from '\.\/([\w.-]+)'/g)) todo.push(m[1]); }
  for (const f of seen) { assert.ok(bridge.includes(`'/${f}'`), `${f} is not served by the bridge`); assert.ok(files.includes(f), `${f} is not packaged`); }
}
// Organize: known topics, any other shared topic, arrows, widgets, and a layout without overlaps
{
  const chat = (id, title, said, extra = {}) => ({ id, type: 'chat', title, system: '', messages: [{ role: 'user', content: said }], w: 440, h: 560, ...extra });
  const cards = [
    chat('a', 'Claude Code', 'Fix the login bug in auth.js'), chat('b', 'GPT-6.3 Astra', 'Write unit tests for the API endpoint'), chat('c', 'Coder 3', 'refactor the backend server'),
    chat('d', 'Designer', 'Make a color palette and a logo'), chat('e', 'Chat 5', 'pick fonts and a layout for the landing page mockup'),
    chat('f', 'Chat 6', 'make a low poly tree', { blender: true }),
    chat('g', 'Chat 7', 'Rezept für Lasagne mit Spinat und Ricotta'), chat('h', 'Chat 8', 'Lasagne ohne Fleisch mit Ricotta'),
    chat('i', 'Chat 9', 'hi'), chat('j', 'Chat 10', 'hello there'),
    { id: 'w', type: 'html', title: 'My thing', code: '<b>hi</b>', widget: true, w: 380, h: 260 },
    { id: 'n', type: 'note', title: 'Note 1', text: 'blog article draft about our launch story', w: 340, h: 320 },
  ];
  const g = Object.fromEntries(groupCards(cards, [{ from: 'i', to: 'a' }]).map(x => [x.name, x.ids.sort().join('')]));
  assert.deepEqual(g, { Code: 'abci', Design: 'de', Lasagne: 'gh', '3D': 'f', Widgets: 'w', Writing: 'n', Other: 'j' });
  assert.equal(topicOf(chat('x', 'Schreiber', 'Schreib mir einen Brief an meine Oma')), 'Writing');
  const { positions, labels } = layoutGroups(groupCards(cards), cards, { x: 100, y: 50 });
  assert.equal(positions.size, cards.length);
  const box = id => { const c = cards.find(k => k.id === id), p = positions.get(id); return [p.x, p.y, p.x + c.w, p.y + c.h]; };
  for (const a of cards) for (const b of cards) if (a !== b) {
    const [ax, ay, ax2, ay2] = box(a.id), [bx, by, bx2, by2] = box(b.id);
    assert.ok(ax2 <= bx || bx2 <= ax || ay2 <= by || by2 <= ay, `${a.id} overlaps ${b.id}`);
  }
  assert.ok(labels.every(l => l.y >= 50 && l.x >= 100));
  assert.deepEqual(groupCards([]), []);
}

// Automatic model upgrades: only a newer version of the very same model
{
  assert.deepEqual(versionOf('gpt-6.3-astra'), { family: 'gpt-#-astra', version: [6, 3], dots: true });
  assert.deepEqual(versionOf('claude-opus-5-5'), { family: 'claude-opus-#', version: [5, 5], dots: false });
  assert.equal(versionOf('claude'), null);
  const oa = ['gpt-6.3-astra', 'gpt-6.4-astra', 'gpt-6.4-astra-mini', 'gpt-6.5-astra-preview', 'gpt-6.4-astra-2026-12-20', 'gpt-6.2-sol', 'gpt-6.10-sol'];
  assert.equal(newerModel('gpt-6.3-astra', oa), 'gpt-6.4-astra');
  assert.equal(newerModel('gpt-6.4-astra', oa), null);
  assert.equal(newerModel('gpt-6.2-sol', oa), 'gpt-6.10-sol', '6.10 is newer than 6.2');
  assert.equal(newerModel('gpt-6.4-astra-mini', oa), null);
  assert.equal(newerModel('gpt-6.3-astra', ['gpt-7-astra', 'gpt-6.4-astra']), 'gpt-7-astra');
  assert.equal(newerModel('claude-opus-5-5', ['claude-opus-5-6', 'claude-opus-5-6-20270101', 'claude-sonnet-6']), 'claude-opus-5-6');
  assert.equal(newerModel('claude-sonnet-5', ['claude-sonnet-5-5']), 'claude-sonnet-5-5');
  // subscriptions are checked against OpenRouter's list, which writes names its own way
  const or = ['openai/gpt-6.4-astra', 'anthropic/claude-opus-5.6', 'google/gemini-3.5-pro'];
  assert.equal(newerModel('codex:gpt-6.3-astra', or, { rename: true }), 'codex:gpt-6.4-astra');
  assert.equal(newerModel('claude:claude-opus-5-5', or, { rename: true }), 'claude:claude-opus-5-6');
  assert.equal(newerModel('gemini:gemini-3-pro', or, { rename: true }), 'gemini:gemini-3.5-pro');
  assert.equal(newerModel('openai/gpt-6.3-astra', or), 'openai/gpt-6.4-astra');
  assert.equal(newerModel('claude:opus', or, { rename: true }), null, 'aliases already follow the newest model');
  assert.equal(newerModel('', or), null);
}

console.log('all tests passed');
