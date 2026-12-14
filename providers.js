// AI provider adapters. Three wire formats cover everything: OpenAI-compatible,
// Anthropic Messages and Google Gemini. Calls go straight from the browser to the
// provider with the user's own key; there is no server in between.

export const PROVIDERS = {
  local:      { label: 'My subscriptions (Claude Code, Codex, Gemini CLI)', kind: 'openai', base: 'http://localhost:4317/v1' },
  openai:     { label: 'OpenAI (GPT)',          kind: 'openai',    base: 'https://api.openai.com/v1' },
  anthropic:  { label: 'Anthropic (Claude)',    kind: 'anthropic', base: 'https://api.anthropic.com/v1' },
  google:     { label: 'Google (Gemini)',       kind: 'google',    base: 'https://generativelanguage.googleapis.com/v1beta' },
  openrouter: { label: 'OpenRouter (300+ models)', kind: 'openai', base: 'https://openrouter.ai/api/v1' },
  xai:        { label: 'xAI (Grok)',            kind: 'openai',    base: 'https://api.x.ai/v1' },
  mistral:    { label: 'Mistral',               kind: 'openai',    base: 'https://api.mistral.ai/v1' },
  groq:       { label: 'Groq',                  kind: 'openai',    base: 'https://api.groq.com/openai/v1' },
  deepseek:   { label: 'DeepSeek',              kind: 'openai',    base: 'https://api.deepseek.com/v1' },
  ollama:     { label: 'Ollama (local)',        kind: 'openai',    base: 'http://localhost:11434/v1', noKey: true },
  lmstudio:   { label: 'LM Studio (local)',     kind: 'openai',    base: 'http://localhost:1234/v1',  noKey: true },
};

// Suggestions only: the model box is free text, and ⟳ loads the account's real list.
// The first entry is what a chat gets when you switch it to that provider.
export const MODEL_HINTS = {
  openai: ['gpt-6.3-astra', 'gpt-6.2-sol', 'gpt-6-astra'],
  openrouter: ['openai/gpt-6.3-astra', 'anthropic/claude-opus-5-5'],
  local: ['claude', 'claude:claude-fable-5-2', 'claude:claude-opus-5-5', 'claude:claude-sonnet-5-5', 'claude:claude-haiku-5-5', 'claude:opus', 'claude:sonnet', 'claude:haiku', 'codex', 'codex:gpt-6.3-astra', 'gemini'],
  anthropic: ['claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5'],
};

// Split a text buffer into complete SSE "data:" payloads; return the unfinished tail.
export function parseSSE(buf) {
  const lines = buf.split(/\r?\n/);
  const rest = lines.pop();
  const data = [];
  for (const l of lines) if (l.startsWith('data:')) data.push(l.slice(5).trim());
  return { data, rest };
}

export function extractDelta(kind, o) {
  if (kind === 'anthropic') return o.type === 'content_block_delta' && o.delta?.type === 'text_delta' ? o.delta.text : '';
  if (kind === 'google') return (o.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('');
  return o.choices?.[0]?.delta?.content || '';
}

export function extractError(o) {
  if (!o || !o.error) return '';
  return typeof o.error === 'string' ? o.error : (o.error.message || JSON.stringify(o.error));
}

export function buildRequest(kind, { base, key, model, messages, system, temperature, maxTokens, extra }) {
  const temp = temperature === '' || temperature == null ? undefined : Number(temperature);
  if (kind === 'anthropic') {
    return {
      url: `${base}/messages`,
      init: {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        body: JSON.stringify({ model, max_tokens: Number(maxTokens) || 8192, messages, system: system || undefined, temperature: temp, stream: true }),
      },
    };
  }
  if (kind === 'google') {
    return {
      url: `${base}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
      init: {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: messages.map(m => ({ role: m.role === 'assistant' ? 'model' : 'user', parts: [{ text: m.content }] })),
          systemInstruction: system ? { parts: [{ text: system }] } : undefined,
          generationConfig: { temperature: temp, maxOutputTokens: Number(maxTokens) || undefined },
        }),
      },
    };
  }
  const headers = { 'content-type': 'application/json' };
  if (key) headers.authorization = `Bearer ${key}`;
  return {
    url: `${base}/chat/completions`,
    init: {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages: system ? [{ role: 'system', content: system }, ...messages] : messages,
        temperature: temp,
        stream: true,
        ...extra, // only the local bridge gets extras; real APIs reject unknown fields
      }),
    },
  };
}

export async function streamChat(cfg, req, onToken, signal) {
  const { url, init } = buildRequest(cfg.kind, { ...req, base: cfg.base, key: cfg.key });
  let res;
  try {
    res = await fetch(url, { ...init, signal });
  } catch (e) {
    if (e.name === 'AbortError') throw e;
    throw new Error(`Could not reach ${cfg.label || cfg.base}. Check the address, your network, or whether this provider allows calls from a browser (CORS). ${e.message}`);
  }
  if (!res.ok) {
    const text = await res.text();
    let msg = text;
    try { msg = extractError(JSON.parse(text)) || text; } catch {}
    throw new Error(`${res.status}: ${msg.slice(0, 500)}`);
  }
  const reader = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const { data, rest } = parseSSE(buf);
    buf = rest;
    for (const d of data) {
      if (!d || d === '[DONE]') continue;
      let o;
      try { o = JSON.parse(d); } catch { continue; }
      const err = extractError(o);
      if (err) throw new Error(err);
      const t = extractDelta(cfg.kind, o);
      if (t) onToken(t);
    }
  }
}

export async function listModels(cfg) {
  if (cfg.kind === 'google') {
    const r = await fetch(`${cfg.base}/models?pageSize=1000`, { headers: { 'x-goog-api-key': cfg.key } });
    if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
    const j = await r.json();
    return (j.models || [])
      .filter(m => (m.supportedGenerationMethods || []).includes('generateContent'))
      .map(m => m.name.replace(/^models\//, ''));
  }
  const headers = cfg.kind === 'anthropic'
    ? { 'x-api-key': cfg.key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }
    : (cfg.key ? { authorization: `Bearer ${cfg.key}` } : {});
  const r = await fetch(`${cfg.base}/models${cfg.kind === 'anthropic' ? '?limit=1000' : ''}`, { headers });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  const j = await r.json();
  return (j.data || j.models || []).map(m => m.id || m.name).filter(Boolean).sort();
}
