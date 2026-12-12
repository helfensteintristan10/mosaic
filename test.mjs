// Run: node test.mjs
import assert from 'node:assert/strict';
import { parseSSE, extractDelta, extractError, buildRequest } from './providers.js';
import { md } from './markdown.js';
import { applyDictionary, cleanupPrompt, transcribeRequest } from './voice.js';
import { teamPrompt, parseAgentMessages } from './team.js';
import { toPrompt, parseModel, claudeLine, parseOptions, AGENTS } from './bridge.mjs';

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

console.log('all tests passed');
