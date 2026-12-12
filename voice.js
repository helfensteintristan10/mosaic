// Voice typing, the Wispr Flow way: record → transcribe with the AI you pick →
// optional clean-up pass by a chat model → your own dictionary of spellings.

export const STT_DEFAULT_MODEL = { openai: 'whisper-1', groq: 'whisper-large-v3-turbo' };

// "wrong => right" per line; whole words, any capitalisation.
export function parseDictionary(text) {
  return String(text || '').split('\n').map(l => l.split('=>').map(s => s.trim())).filter(p => p.length === 2 && p[0] && p[1]);
}
export function applyDictionary(text, dict) {
  let out = text;
  for (const [from, to] of parseDictionary(dict)) {
    const re = new RegExp(`(^|[^\\p{L}\\p{N}])${from.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=$|[^\\p{L}\\p{N}])`, 'giu');
    out = out.replace(re, (_, pre) => pre + to);
  }
  return out;
}

export function cleanupPrompt(text, dict) {
  const words = parseDictionary(dict).map(p => p[1]);
  return 'Clean up this dictated text. Remove filler words (um, uh, like, you know), fix punctuation, capitalisation and obvious mis-hearings, '
    + 'and keep the speaker\'s meaning, wording and language. Do not answer it, comment on it or add anything. Reply with only the cleaned text.'
    + (words.length ? `\nPreferred spellings: ${words.join(', ')}` : '')
    + `\n\nText:\n${text}`;
}

const b64 = async blob => {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(s);
};

// Build the HTTP request for a transcription. kind 'openai' = any server with /audio/transcriptions
// (OpenAI, Groq, a local Whisper server…); kind 'google' = Gemini listening to the audio.
export async function transcribeRequest(cfg, blob, model, language) {
  if (cfg.kind === 'google') {
    if (!model) throw new Error('Type a Gemini model for voice typing in Settings → Voice.');
    return {
      url: `${cfg.base}/models/${encodeURIComponent(model)}:generateContent`,
      init: {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': cfg.key },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [
          { text: `Transcribe this audio exactly${language ? ` (language: ${language})` : ''}. Reply with only the transcript.` },
          { inline_data: { mime_type: blob.type || 'audio/webm', data: await b64(blob) } },
        ] }] }),
      },
    };
  }
  if (cfg.kind !== 'openai') throw new Error(`${cfg.label} can't transcribe audio. Pick another AI in Settings → Voice.`);
  const form = new FormData();
  form.append('file', blob, 'speech.' + ((blob.type.split('/')[1] || 'webm').split(';')[0]));
  form.append('model', model || STT_DEFAULT_MODEL[cfg.id] || 'whisper-1');
  if (language) form.append('language', language);
  return { url: `${cfg.base}/audio/transcriptions`, init: { method: 'POST', headers: cfg.key ? { authorization: `Bearer ${cfg.key}` } : {}, body: form } };
}

export async function transcribe(cfg, blob, model, language) {
  const { url, init } = await transcribeRequest(cfg, blob, model, language);
  const r = await fetch(url, init);
  const t = await r.text();
  let j; try { j = JSON.parse(t); } catch { j = {}; }
  if (!r.ok) throw new Error(`${r.status}: ${(j.error?.message || t).slice(0, 300)}`);
  if (cfg.kind === 'google') return (j.candidates?.[0]?.content?.parts || []).map(p => p.text || '').join('').trim();
  return (j.text || '').trim();
}

// Start recording; returns stop() which resolves to the recorded audio.
export async function startRecording() {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const type = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg'].find(t => MediaRecorder.isTypeSupported(t)) || '';
  const rec = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks = [];
  rec.ondataavailable = e => e.data.size && chunks.push(e.data);
  rec.start();
  return () => new Promise(done => {
    rec.onstop = () => { stream.getTracks().forEach(t => t.stop()); done(new Blob(chunks, { type: rec.mimeType || type || 'audio/webm' })); };
    rec.stop();
  });
}
