// Run: node test.mjs
import assert from 'node:assert/strict';
import { parseSSE, extractDelta, extractError, buildRequest } from './providers.js';
import { md } from './markdown.js';
import { applyDictionary, cleanupPrompt, transcribeRequest } from './voice.js';
import { teamPrompt, parseAgentMessages, parseSpawns } from './team.js';
import { parseWhen, speakable } from './extras.js';
import { CATALOG, validatePlugin, parseSkillMd, toSkillMd, safeCss, skillsPrompt, parseSkillRequest } from './plugins.js';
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

console.log('all tests passed');
