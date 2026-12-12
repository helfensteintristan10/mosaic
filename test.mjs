// Run: node test.mjs
import assert from 'node:assert/strict';
import { parseSSE, extractDelta, extractError, buildRequest } from './providers.js';
import { md } from './markdown.js';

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

console.log('all tests passed');
