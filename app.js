import { PROVIDERS, MODEL_HINTS, streamChat, listModels } from './providers.js';
import { md, esc } from './markdown.js';
import { startRecording, transcribe, applyDictionary, cleanupPrompt } from './voice.js';
import { teamPrompt, parseAgentMessages, parseSpawns } from './team.js';
import { parseWhen, speakable, monthKey, goalsPrompt, parseGoalsDone } from './extras.js';
import { bridgeComputer, anthropicComputerTurn, openaiComputerTurn, COMPUTER_PROMPT } from './computer-loop.js';
import { codeBlocks, blenderBlocks, BLENDER_PROMPT } from './workbench.js';
import { weatherWidget, clockWidget, calendarWidget } from './widgets.js';
import { groupCards, layoutGroups } from './organize.js';
import { SOUNDS, playKey } from './sounds.js';
import { newerModel, versionOf } from './models.js';
import { CATALOG, validatePlugin, parseSkillMd, toSkillMd, skillsPrompt, parseSkillRequest, slug } from './plugins.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const uid = () => Math.random().toString(36).slice(2, 10);
const STORE = 'mosaic.v1';

const THEMES = {
  classic:  { bg: '#f6f7f9', panel: '#ffffff', card: '#ffffff', text: '#1f2328', muted: '#656d76', border: '#d0d7de', accent: '#0969da' },
  dark:     { bg: '#0f1115', panel: '#171a21', card: '#1c2029', text: '#e6e8ee', muted: '#8a90a0', border: '#2a2f3a', accent: '#7c9cff' },
  light:    { bg: '#f4f5f7', panel: '#ffffff', card: '#ffffff', text: '#1d2129', muted: '#69707d', border: '#dfe2e8', accent: '#3b6cff' },
  midnight: { bg: '#070b1a', panel: '#0d1430', card: '#111a3d', text: '#dfe6ff', muted: '#7d89b8', border: '#1f2b5c', accent: '#8f7cff' },
  forest:   { bg: '#0d1612', panel: '#13201a', card: '#172a21', text: '#e2efe7', muted: '#86a395', border: '#24392e', accent: '#5fd39a' },
  sunset:   { bg: '#1a1014', panel: '#24161c', card: '#2c1a22', text: '#fbe9ee', muted: '#b48a98', border: '#40252f', accent: '#ff8a5c' },
  paper:    { bg: '#f3eee3', panel: '#fbf8f1', card: '#fffdf8', text: '#2b2620', muted: '#7d7466', border: '#e2d9c7', accent: '#b4652f' },
  mono:     { bg: '#000000', panel: '#0b0b0b', card: '#111111', text: '#f2f2f2', muted: '#8c8c8c', border: '#2b2b2b', accent: '#ffffff' },
  ocean:    { bg: '#06161d', panel: '#0a222c', card: '#0e2b38', text: '#dff5ff', muted: '#7fa9bb', border: '#18414f', accent: '#2ec4e6' },
};
const FONTS = { 'System': 'system-ui, sans-serif', 'Inter': 'Inter, system-ui, sans-serif', 'Serif': 'Georgia, "Times New Roman", serif', 'Mono': 'ui-monospace, Menlo, Consolas, monospace', 'Rounded': '"SF Pro Rounded", "Nunito", system-ui, sans-serif' };
const CARD_SIZE = { chat: [440, 560], note: [340, 320], html: [420, 380], web: [560, 460] };

function newCanvas(name) { return { id: uid(), name, cards: [], arrows: [], view: { x: 40, y: 40, z: 1 } }; }
function defaults() {
  const c = newCanvas('Main');
  return {
    v: 1,
    settings: { theme: 'classic', accent: '', wallpaper: '', cardOpacity: 1, blur: 0, font: 'System', fontSize: 14, radius: 8, design: 2, grid: true, compact: false, canvasOnly: false, flowMaxHops: 10, customCss: '', defaultProvider: 'openai', defaultModel: '', confirmDelete: false, sendOnEnter: true,
      agentsTalk: false, notify: false, readAloud: false, voiceProvider: 'openai', voiceModel: '', voiceLanguage: '', voiceCleanup: true, cleanupProvider: '', cleanupModel: '', dictionary: '', voiceAutoSend: false,
      computerUse: false, computerMode: 'ask', computerMaxSteps: 40,
      panel: false, panelTab: 'code', panelAgent: '', blenderMode: 'ask',
      goalsToAgents: true, typingSound: 'off', typingVolume: 0.5, ttsEngine: 'system', ttsVoice: '', ttsRate: 1, ttsPitch: 1, ttsVolume: 1, piperVoice: '', piperSpeaker: 0, elevenVoice: '', elevenModel: 'eleven_multilingual_v2',
      // One click opens a new chat with this AI; click again for another copy.
      quickAgents: [{ label: 'GPT-6.3 Astra', provider: 'local', model: 'codex:gpt-6.3-astra' }, { label: 'Claude Code', provider: 'local', model: 'claude' }] },
    providers: {},  // id -> { key, base } overrides for built-ins
    custom: [],     // [{ id, label, kind, base, key }]
    skills: [
      { name: 'review', description: 'Careful review: bugs and risks first', text: 'Review the following carefully. List bugs and risks first, then improvements.' },
      { name: 'eli5', description: 'Explain simply for a beginner', text: 'Explain this simply, as if I were new to the topic:' },
      { name: 'card', description: 'Build a tool or widget the user can pin as a live card', auto: true, text: 'Build this as one self-contained HTML file (inline CSS and JS, no external files) in a single ```html code block, so I can pin it as a live card:' },
    ],
    plugins: [], scheduled: [], goals: [], widgets: [], // widgets: your own designs [{ id, name, html }] // goals: [{ id, month: '2026-12', text, done }]
    canvases: [c], active: c.id, trash: [],
  };
}
function load() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE));
    if (s && s.v === 1 && s.canvases?.length) { const d = defaults(); return { ...d, ...s, settings: { ...d.settings, ...s.settings } }; }
  } catch {}
  return defaults();
}
let S = load();
if (S.settings.design !== 2) Object.assign(S.settings, { design: 2, theme: 'classic', accent: '', font: 'System', radius: 8, cardOpacity: 1, blur: 0 });
// The desktop app opens Mosaic with its built-in bridge key in the address (#bridge=…).
const bridgeKey = new URLSearchParams(location.hash.slice(1)).get('bridge');
if (bridgeKey) {
  S.providers.local = { key: bridgeKey, base: location.origin + '/v1' };
  if (S.settings.defaultProvider === 'openai' && !S.settings.defaultModel) Object.assign(S.settings, { defaultProvider: 'local', defaultModel: 'claude' });
  history.replaceState(null, '', location.pathname);
  localStorage.setItem(STORE, JSON.stringify(S));
}
let saveTimer;
function save() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (wiped) return;
    try { localStorage.setItem(STORE, JSON.stringify(S)); }
    catch (e) { toast('Could not save: ' + e.message); }
  }, 250);
}
// Write a pending save at once when Mosaic closes or reloads, so the last change isn't lost.
function saveNow() { clearTimeout(saveTimer); if (wiped) return; try { localStorage.setItem(STORE, JSON.stringify(S)); } catch {} }
addEventListener('pagehide', saveNow);

const running = new Map(); // card id -> AbortController
let selected = null, focusId = null;
const canvas = () => S.canvases.find(c => c.id === S.active) || S.canvases[0];
const findCard = id => { for (const c of S.canvases) { const k = c.cards.find(x => x.id === id); if (k) return [k, c]; } return []; };

// ---------- providers ----------
function providerList() {
  return [...Object.entries(PROVIDERS).map(([id, p]) => ({ id, ...p })), ...S.custom];
}
function providerCfg(id) {
  const custom = S.custom.find(p => p.id === id);
  if (custom) return custom;
  const p = PROVIDERS[id];
  if (!p) return null;
  const o = S.providers[id] || {};
  return { id, ...p, base: (o.base || p.base).replace(/\/+$/, ''), key: o.key || '' };
}

// ---------- appearance ----------
function applyAppearance() {
  const st = S.settings, t = THEMES[st.theme] || THEMES.classic, r = document.documentElement.style;
  for (const [k, v] of Object.entries(t)) r.setProperty('--' + k, v);
  if (st.accent) r.setProperty('--accent', st.accent);
  r.setProperty('--font', FONTS[st.font] || st.font);
  r.setProperty('--fs', st.fontSize + 'px');
  r.setProperty('--radius', st.radius + 'px');
  r.setProperty('--card-alpha', st.cardOpacity);
  r.setProperty('--blur', st.blur + 'px');
  document.body.classList.toggle('grid', !!st.grid);
  document.body.classList.toggle('compact', !!st.compact);
  document.body.classList.toggle('canvas-only', !!st.canvasOnly);
  const wp = $('#wallpaper'), url = (st.wallpaper || '').trim();
  wp.innerHTML = ''; wp.style.backgroundImage = '';
  if (/\.(mp4|webm|mov)(\?|$)/i.test(url)) {
    const v = document.createElement('video');
    Object.assign(v, { src: url, autoplay: true, loop: true, muted: true, playsInline: true });
    wp.append(v);
  } else if (/^(https?:|data:image\/)/i.test(url)) wp.style.backgroundImage = `url("${url.replace(/"/g, '%22')}")`;
  else if (url) wp.style.background = url; // any CSS background, e.g. a gradient
  $('#custom-css').textContent = S.plugins.filter(p => p.enabled && p.css).map(p => p.css).join('\n') + '\n' + (st.customCss || '');
}

// ---------- canvas view ----------
const vp = $('#viewport'), world = $('#world');
function applyView() {
  const v = canvas().view;
  world.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.z})`;
  vp.style.setProperty('--z', v.z);
  vp.style.setProperty('--gx', v.x + 'px');
  vp.style.setProperty('--gy', v.y + 'px');
  $('#zoom-label').textContent = Math.round(v.z * 100) + '%';
}
function toWorld(sx, sy) {
  const r = vp.getBoundingClientRect(), v = canvas().view;
  return { x: (sx - r.left - v.x) / v.z, y: (sy - r.top - v.y) / v.z };
}
function zoomAt(f, sx, sy) {
  const v = canvas().view, r = vp.getBoundingClientRect();
  const nz = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, v.z * f));
  const px = sx - r.left, py = sy - r.top;
  v.x = px - (px - v.x) * (nz / v.z); v.y = py - (py - v.y) * (nz / v.z); v.z = nz;
  applyView(); save();
}
const ZOOM_MIN = 0.05, ZOOM_MAX = 3;
function zoomFit() {
  const cs = canvas().cards;
  if (!cs.length) return animateView({ x: 40, y: 40, z: 1 });
  const ls = canvas().labels || [];
  const minX = Math.min(...cs.map(c => c.x)), minY = Math.min(...cs.map(c => c.y), ...ls.map(l => l.y));
  const maxX = Math.max(...cs.map(c => c.x + c.w)), maxY = Math.max(...cs.map(c => c.y + c.h));
  const r = vp.getBoundingClientRect();
  const z = Math.min(1.5, Math.max(ZOOM_MIN, Math.min((r.width - 80) / (maxX - minX), (r.height - 80) / (maxY - minY))));
  animateView({ z, x: 40 - minX * z + ((r.width - 80) - (maxX - minX) * z) / 2, y: 40 - minY * z + ((r.height - 80) - (maxY - minY) * z) / 2 });
}
// Glide to a view instead of jumping (zoom buttons, fit, organize). Respects "reduce motion".
let viewAnim = 0;
const stopViewAnim = () => { cancelAnimationFrame(viewAnim); viewAnim = 0; };
function animateView(to, ms = 280) {
  stopViewAnim();
  const v = canvas().view, from = { ...v }, t0 = performance.now();
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) ms = 0;
  const step = now => {
    const k = ms ? Math.min(1, (now - t0) / ms) : 1, e = 1 - Math.pow(1 - k, 3);
    // zoom moves on a log scale so it feels even at every level
    v.z = from.z * Math.pow(to.z / from.z, e); v.x = from.x + (to.x - from.x) * e; v.y = from.y + (to.y - from.y) * e;
    applyView();
    if (k < 1) viewAnim = requestAnimationFrame(step); else { viewAnim = 0; save(); }
  };
  viewAnim = requestAnimationFrame(step);
}
function zoomBy(f) {
  const v = canvas().view, r = vp.getBoundingClientRect(), px = r.width / 2, py = r.height / 2;
  const z = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, v.z * f));
  animateView({ z, x: px - (px - v.x) * (z / v.z), y: py - (py - v.y) * (z / v.z) }, 180);
}

// ---------- rendering ----------
function render() {
  renderPanel();
  renderCanvasList();
  renderQuickAgents();
  renderMyWidgets();
  renderAgents();
  applyView();
  const host = $('#cards'), layer = $('#focus-layer'), cards = canvas().cards, keep = new Map(), state = cardState();
  // Live cards and web pages whose content is unchanged stay in place, so they don't reload.
  for (const el of [...host.children, ...layer.children]) {
    const c = cards.find(k => k.id === el.dataset.id);
    if (c && el._sig && el._card === c && el._sig === cardSig(c) && el.parentNode === (c.id === focusId ? layer : host)) keep.set(c.id, el); else el.remove();
  }
  for (const c of cards) {
    const el = keep.get(c.id);
    if (!el) { (c.id === focusId ? layer : host).append(cardEl(c)); continue; }
    Object.assign(el.style, { transform: at(c), width: c.w + 'px', height: c.h + 'px', zIndex: c.z || '' });
    el.classList.toggle('selected', c.id === selected);
  }
  restoreCardState(state);
  renderLabels();
  $('#empty-hint').hidden = cards.length > 0;
  drawArrows();
}
const cardSig = c => (c.type === 'html' || c.type === 'web') ? JSON.stringify([c.code, c.url, c.editing, c.title, c.id === focusId]) : null;
// What the person was doing in the cards (typing, scroll position), so a redraw doesn't lose it.
function cardState() {
  const a = document.activeElement, id = a?.closest?.('.card')?.dataset.id;
  const scroll = new Map($$('.card .msgs').map(b => [b.closest('.card').dataset.id, [b.scrollTop, b.scrollHeight - b.scrollTop - b.clientHeight < 40]]));
  return { id, cls: id && a.matches('textarea, input') && a.className, sel: id && a.matches('textarea, input') ? [a.selectionStart, a.selectionEnd] : null, scroll };
}
function restoreCardState({ id, cls, sel, scroll }) {
  for (const [cid, [top, atBottom]] of scroll) { const b = cardDom(cid)?.querySelector('.msgs'); if (b) b.scrollTop = atBottom ? b.scrollHeight : top; }
  const f = id && cls && cardDom(id)?.querySelector('.' + cls.trim().split(/\s+/)[0]);
  if (f && document.activeElement !== f) { f.focus({ preventScroll: true }); try { if (sel) f.setSelectionRange(...sel); } catch {} }
}
function renderLabels() {
  $('#group-labels').innerHTML = (canvas().labels || []).map(l => `<div class="group-tag" style="left:${l.x}px;top:${l.y}px">${esc(l.text)} <span>${l.count}</span></div>`).join('');
}
// ---------- agents panel ----------
function agentStatus(c) {
  if (running.has(c.id)) return ['working', '●', 'working'];
  if (c.messages.at(-1)?.error) return ['failed', '⚠', 'failed'];
  if (c.unread) return ['done', '✓', 'finished, not read yet'];
  return ['idle', '○', 'idle'];
}
// Each copy gets its own name ("Claude Code 2", …) so agents can message each other by name.
function openQuickAgent(q) {
  const names = new Set(canvas().cards.map(k => k.title));
  let title = q.label, n = 1;
  while (names.has(title)) title = `${q.label} ${++n}`;
  addCard('chat', { title, provider: q.provider, model: q.model });
}
function renderQuickAgents() {
  const box = $('#quick-agents'); box.innerHTML = '';
  for (const q of S.settings.quickAgents) {
    const b = document.createElement('button');
    b.textContent = `＋ ${q.label}`; b.title = `New ${q.label} chat (${providerCfg(q.provider)?.label || q.provider}, ${q.model || 'default model'})`;
    b.onclick = () => openQuickAgent(q);
    box.append(b);
  }
}
function renderAgents() {
  const ul = $('#agent-list'); ul.innerHTML = '';
  const all = S.canvases.flatMap(cv => cv.cards.filter(k => k.type === 'chat').map(c => [c, cv]));
  if (!all.length) { ul.innerHTML = '<li class="hint" style="padding:4px 8px">No chats yet</li>'; return; }
  for (const [c, cv] of all) {
    const [cls, icon, label] = agentStatus(c);
    const li = document.createElement('li');
    li.innerHTML = `<button class="name" title="${esc(c.title)}: ${label}${S.canvases.length > 1 ? ' · ' + esc(cv.name) : ''}"><span class="st st-${cls}" aria-label="${label}">${icon}</span> ${esc(c.title)}</button>`;
    li.querySelector('button').onclick = () => jumpTo(c, cv);
    ul.append(li);
  }
}
function jumpTo(c, cv) {
  S.active = cv.id; focusId = null; selected = c.id; c.unread = false;
  const r = vp.getBoundingClientRect(); cv.view.z = 1; cv.view.x = r.width / 2 - c.x - c.w / 2; cv.view.y = r.height / 2 - c.y - c.h / 2;
  save(); render();
}

function renderCanvasList() {
  const ul = $('#canvas-list'); ul.innerHTML = '';
  for (const c of S.canvases) {
    const li = document.createElement('li');
    li.className = c.id === S.active ? 'active' : '';
    li.innerHTML = `<button class="name">${esc(c.name)}</button><button class="x" title="Delete canvas" aria-label="Delete canvas">×</button>`;
    li.querySelector('.name').onclick = () => { S.active = c.id; focusId = null; save(); render(); };
    li.querySelector('.name').ondblclick = async () => { const n = await ask('Rename canvas', c.name); if (n) { c.name = n; save(); renderCanvasList(); } };
    li.querySelector('.x').onclick = () => {
      if (S.canvases.length === 1) return toast('Keep at least one canvas.');
      if (!confirm(`Delete canvas "${c.name}" and its ${c.cards.length} cards?`)) return;
      S.canvases = S.canvases.filter(x => x !== c);
      if (S.active === c.id) S.active = S.canvases[0].id;
      save(); render();
    };
    ul.append(li);
  }
}

function cardEl(c) {
  const el = document.createElement('div');
  el.className = `card type-${c.type}` + (c.id === selected ? ' selected' : '') + (running.has(c.id) ? ' busy' : '');
  el.dataset.id = c.id;
  Object.assign(el.style, { transform: at(c), width: c.w + 'px', height: c.h + 'px', zIndex: c.z || '' });
  el._sig = cardSig(c); el._card = c;
  let extra = '';
  if (c.type === 'chat') {
    extra = `<select class="prov" title="AI provider">${providerList().map(p => `<option value="${esc(p.id)}" ${p.id === c.provider ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select>
      <input class="model" list="ml-${c.id}" value="${esc(c.model)}" placeholder="model" title="Model: type any model name"><datalist id="ml-${c.id}">${(MODEL_HINTS[c.provider] || []).map(m => `<option value="${esc(m)}">`).join('')}</datalist>
      <button class="fetch" title="Load this provider's models" aria-label="Load models">⟳</button>
      <button class="opts" title="Chat settings" aria-label="Chat settings">⚙</button>`;
  } else if (c.type === 'note' || c.type === 'html') {
    extra = `<button class="toggle" title="Edit / view">${c.editing ? '👁' : '✏️'}</button>`;
  }
  el.innerHTML = `<header><span class="title" spellcheck="false">${esc(c.title)}</span>${extra}
    <button class="max" title="Focus (F)" aria-label="Focus">${c.id === focusId ? '🗗' : '⤢'}</button>
    <button class="del" title="Delete card" aria-label="Delete card">×</button></header>
    <div class="body"></div><div class="port" title="Drag to another card to connect a flow"></div>${['e', 's', 'w', 'sw', 'se'].map(d => `<div class="rs rs-${d}" data-dir="${d}"></div>`).join('')}`;
  fillBody(el, c);
  bindCard(el, c);
  return el;
}

function fillBody(el, c) {
  const body = el.querySelector('.body');
  body.className = 'body ' + c.type;
  if (c.type === 'chat') {
    body.innerHTML = `${c.showOpts ? `<div class="chat-opts">
        <label>System prompt</label><textarea class="sys" placeholder="Who should this agent be?">${esc(c.system || '')}</textarea>
        <label>Temperature</label><input class="temp" type="number" step="0.1" min="0" max="2" placeholder="model default" value="${esc(c.temperature ?? '')}">
        ${c.provider === 'local' ? `<label>Permissions</label><select class="perm">${[['default', 'Ask (refuse anything risky)'], ['acceptEdits', 'Auto-accept edits'], ['plan', 'Plan only (Claude)'], ['bypassPermissions', 'No guardrails']].map(([v, l]) => `<option value="${v}" ${v === (c.permissions || 'default') ? 'selected' : ''}>${l}</option>`).join('')}</select>
        <label>Working folder</label><input class="cwd" placeholder="default: your home folder" value="${esc(c.cwd || '')}" title="Full path of the folder this agent works in, e.g. C:\\Projects\\site or /Users/you/site">` : ''}
        ${S.settings.computerUse ? `<label>Computer</label><label class="hint"><input type="checkbox" class="cu" ${c.computer ? 'checked' : ''}> 🖥 Can control this computer (Settings → Computer)</label>` : ''}
        <label>Blender</label><label class="hint"><input type="checkbox" class="bl" ${c.blender ? 'checked' : ''}> 🧊 Can use Blender (🧊 panel on the right)</label>
        <label>Model</label><label class="hint"><input type="checkbox" class="pin" ${c.pinModel ? 'checked' : ''}> Keep this model (don't switch to newer versions)</label>
        <label>Max tokens</label><input class="maxt" type="number" min="1" placeholder="8192" value="${esc(c.maxTokens ?? '')}">
        <label></label><div><button class="clear">🧹 Clear chat</button> <button class="dup">⧉ Duplicate</button> <button class="export">⬇ Export .md</button></div>
      </div>` : ''}
      ${S.scheduled.filter(x => x.card === c.id).map(x => `<div class="sched">⏰ ${new Date(x.at).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}: ${esc(x.text.slice(0, 60))}${x.text.length > 60 ? '…' : ''} <button data-x="${x.id}">Cancel</button></div>`).join('')}
      <div class="msgs" aria-live="polite"></div>
      <form class="composer"><textarea class="prompt" rows="1" placeholder="Ask ${esc(providerCfg(c.provider)?.label || 'AI')}…  /skill  @card">${esc(c.draft || '')}</textarea>
      <button type="button" class="later" title="Send later" aria-label="Send later">⏰</button>
      <button type="button" class="mic ${dictation?.card === c ? 'rec' : ''}" title="Voice typing (Ctrl+M)" aria-label="Voice typing">${dictation?.card === c ? '⏺' : '🎙'}</button>
      ${running.has(c.id) ? '<button type="button" class="stop">■ Stop</button>' : '<button class="send">Send</button>'}</form>`;
    renderMsgs(el, c);
  } else if (c.type === 'note') {
    body.innerHTML = c.editing ? `<textarea placeholder="Markdown note…">${esc(c.text || '')}</textarea>` : `<div class="md">${md(c.text || '*Empty note: click ✏️ to write.*')}</div>`;
  } else if (c.type === 'html') {
    body.innerHTML = c.editing ? `<div class="html-edit" style="flex:1;display:flex"><textarea placeholder="<h1>Hello</h1>">${esc(c.code || '')}</textarea></div>` : '<iframe sandbox="allow-scripts allow-forms allow-modals" title="Live card"></iframe>';
    const f = body.querySelector('iframe'); if (f) f.srcdoc = c.code || '<p style="font-family:sans-serif;color:#888">Empty card: click ✏️ to add HTML, or pin an ```html block from a chat.</p>';
  } else if (c.type === 'web') {
    body.innerHTML = `<form class="web-bar"><input value="${esc(c.url || '')}" placeholder="https://…"><button>Go</button><button type="button" class="open" title="Open in new tab">↗</button></form>
      ${c.url ? '<iframe sandbox="allow-scripts allow-same-origin allow-forms allow-popups" referrerpolicy="no-referrer" title="Web page"></iframe>' : '<p class="hint" style="padding:12px">Some sites refuse to be shown inside other pages; use ↗ for those.</p>'}`;
    const f = body.querySelector('iframe'); if (f) f.src = c.url;
  }
}

function renderMsgs(el, c) {
  const box = el.querySelector('.msgs'); if (!box) return;
  const atBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 40;
  box.innerHTML = c.messages.length ? '' : `<p class="hint">New chat on <b>${esc(providerCfg(c.provider)?.label || c.provider)}</b>${c.model ? ' · ' + esc(c.model) : ''}. Type a message below.</p>`;
  c.messages.forEach((m, i) => {
    const d = document.createElement('div');
    d.className = 'msg ' + (m.error ? 'error' : m.role);
    if (m.role === 'user') d.textContent = m.shown ?? m.content;
    else if (m.error) {
      d.textContent = '⚠ ' + m.error;
      if (i === c.messages.length - 1) { const b = document.createElement('button'); b.textContent = '↻ Retry'; b.onclick = () => retry(c); d.append(document.createElement('br'), b); }
    }
    else {
      d.innerHTML = `<div class="md">${md(m.content) || '<span class="hint">…</span>'}</div>`;
      $$('pre', d).forEach(pre => {
        const b = document.createElement('button'), code = pre.querySelector('code').textContent; b.className = 'pin';
        if (pre.dataset.lang === 'html' || pre.dataset.lang === 'svg') { b.textContent = '📌 Pin as card'; b.onclick = () => addCard('html', { code, title: 'Card from ' + c.title }, nextTo(c)); }
        else { b.textContent = 'Copy'; b.onclick = () => navigator.clipboard.writeText(code).then(() => toast('Copied')); }
        pre.append(b);
      });
      if (!m.pending) {
        const meta = document.createElement('div'); meta.className = 'meta';
        meta.innerHTML = `<span>${esc(m.model || '')}</span><button data-a="copy">Copy</button><button data-a="note">→ Note</button><button data-a="speak" title="Read aloud (click again to stop)">🔊</button>${i === c.messages.length - 1 ? '<button data-a="retry">↻ Retry</button>' : ''}`;
        meta.onclick = e => {
          const a = e.target.dataset.a;
          if (a === 'copy') navigator.clipboard.writeText(m.content).then(() => toast('Copied'));
          if (a === 'note') addCard('note', { text: m.content, title: 'From ' + c.title }, nextTo(c));
          if (a === 'retry') retry(c);
          if (a === 'speak') speaking() ? stopSpeaking() : speak(m.content);
        };
        d.append(meta);
      }
    }
    box.append(d);
  });
  if (atBottom) box.scrollTop = box.scrollHeight;
}
const rafs = new Map();
function refreshMsgs(c) {
  if (rafs.has(c.id)) return;
  rafs.set(c.id, requestAnimationFrame(() => { rafs.delete(c.id); const el = cardDom(c.id); if (el) renderMsgs(el, c); renderPanel(); }));
}
const cardDom = id => document.querySelector(`.card[data-id="${id}"]`);
function rerenderCard(c) { const el = cardDom(c.id); if (el) { const st = cardState(); el.replaceWith(cardEl(c)); restoreCardState(st); } drawArrows(); renderPanel(); }

function bindCard(el, c) {
  const h = el.querySelector('header'), title = el.querySelector('.title');
  el.addEventListener('pointerdown', () => { select(c.id); toFront(c, el); });
  title.ondblclick = e => { e.stopPropagation(); title.contentEditable = 'true'; title.focus(); document.getSelection().selectAllChildren(title); };
  title.onblur = () => { title.contentEditable = 'false'; c.title = title.textContent.trim() || c.title; save(); renderAgents(); drawArrows(); };
  title.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); title.blur(); } };
  h.ondblclick = e => { if (e.target === h) toggleFocus(c.id); };
  h.addEventListener('pointerdown', e => {
    if (e.target.closest('button,select,input') || title.isContentEditable || c.id === focusId) return;
    el.classList.add('moving');
    dragPointer(e, (dx, dy) => { c.x += dx; c.y += dy; el.style.transform = at(c); arrowsSoon(); }, () => { el.classList.remove('moving'); c.x = Math.round(c.x); c.y = Math.round(c.y); el.style.transform = at(c); });
  });
  // Resize from the right, bottom or left edge, or a bottom corner.
  $$('.rs', el).forEach(r => r.addEventListener('pointerdown', e => {
    e.stopPropagation();
    const d = r.dataset.dir;
    let w = c.w, h = c.h; // unclamped size, so the edge follows the pointer back after hitting the minimum
    dragPointer(e, (dx, dy) => {
      if (d.includes('e')) w += dx;
      if (d.includes('s')) h += dy;
      if (d.includes('w')) { w -= dx; const nw = Math.max(MIN_W, w); c.x += c.w - nw; c.w = nw; }
      c.w = Math.max(MIN_W, w); c.h = Math.max(MIN_H, h);
      Object.assign(el.style, { transform: at(c), width: c.w + 'px', height: c.h + 'px' });
      arrowsSoon();
    });
  }));
  el.querySelector('.port').addEventListener('pointerdown', e => startConnect(e, c));
  el.querySelector('.del').onclick = () => deleteCard(c.id);
  el.querySelector('.max').onclick = () => toggleFocus(c.id);
  const tg = el.querySelector('.toggle');
  if (tg) tg.onclick = () => { c.editing = !c.editing; save(); rerenderCard(c); };

  if (c.type === 'chat') {
    el.querySelector('.prov').onchange = e => { c.provider = e.target.value; c.model = MODEL_HINTS[c.provider]?.[0] || ''; save(); rerenderCard(c); };
    el.querySelector('.model').onchange = e => { c.model = e.target.value.trim(); save(); };
    el.querySelector('.fetch').onclick = async () => {
      const cfg = providerCfg(c.provider);
      try {
        const ms = await listModels(cfg);
        el.querySelector('datalist').innerHTML = ms.map(m => `<option value="${esc(m)}">`).join('');
        toast(`${ms.length} models loaded: click the model box to pick one.`);
      } catch (e) { toast('Could not load models: ' + e.message.slice(0, 200)); }
    };
    el.querySelector('.opts').onclick = () => { c.showOpts = !c.showOpts; save(); fillBody(el, c); bindBody(el, c); };
    bindBody(el, c);
  } else if (c.type === 'note') {
    const ta = el.querySelector('textarea'); if (ta) ta.oninput = () => { c.text = ta.value; save(); };
  } else if (c.type === 'html') {
    const ta = el.querySelector('textarea'); if (ta) ta.oninput = () => { c.code = ta.value; save(); };
  } else if (c.type === 'web') {
    el.querySelector('.web-bar').onsubmit = e => {
      e.preventDefault();
      let u = el.querySelector('.web-bar input').value.trim();
      if (u && !/^https?:\/\//i.test(u)) u = 'https://' + u;
      c.url = u; save(); rerenderCard(c);
    };
    el.querySelector('.open').onclick = () => c.url && window.open(c.url, '_blank', 'noopener');
  }
}

function bindBody(el, c) {
  const form = el.querySelector('.composer'), ta = form.querySelector('textarea');
  const grow = () => { ta.style.height = 'auto'; ta.style.height = Math.min(160, ta.scrollHeight) + 'px'; };
  ta.oninput = () => { grow(); c.draft = ta.value; save(); };
  if (ta.value) requestAnimationFrame(grow);
  ta.onkeydown = e => {
    if (e.key === 'Enter' && !e.shiftKey && S.settings.sendOnEnter) { e.preventDefault(); form.requestSubmit(); }
  };
  form.onsubmit = e => {
    e.preventDefault();
    const t = ta.value.trim(); if (!t || running.has(c.id)) return;
    ta.value = ''; c.draft = ''; save(); sendChat(c, t);
  };
  form.querySelector('.mic').onclick = () => toggleDictation(c);
  form.querySelector('.later').onclick = async () => {
    const t = ta.value.trim(); if (!t) return toast('Write the message first, then press ⏰.');
    const when = await ask('Send when? e.g. 30m, 2h, 1h 30m or 14:30', '1h');
    if (when === null) return;
    const at = parseWhen(when);
    if (!at) return toast('I didn\'t understand that time. Try 30m, 2h or 14:30.');
    S.scheduled.push({ id: uid(), card: c.id, text: t, at });
    ta.value = ''; c.draft = ''; save(); rerenderCard(c);
    toast(`Scheduled for ${new Date(at).toLocaleString([], { weekday: 'short', hour: '2-digit', minute: '2-digit' })}. Mosaic must be open then.`);
  };
  $$('.sched [data-x]', el).forEach(b => b.onclick = () => { S.scheduled = S.scheduled.filter(x => x.id !== b.dataset.x); save(); rerenderCard(c); });
  const stop = form.querySelector('.stop'); if (stop) stop.onclick = () => running.get(c.id)?.abort();
  const sys = el.querySelector('.sys'); if (sys) sys.oninput = () => { c.system = sys.value; save(); };
  const temp = el.querySelector('.temp'); if (temp) temp.oninput = () => { c.temperature = temp.value; save(); };
  const perm = el.querySelector('.perm'); if (perm) perm.onchange = () => { c.permissions = perm.value; save(); };
  const cwd = el.querySelector('.cwd'); if (cwd) cwd.oninput = () => { c.cwd = cwd.value.trim(); save(); };
  const cu = el.querySelector('.cu'); if (cu) cu.onchange = () => { c.computer = cu.checked; save(); };
  const bl = el.querySelector('.bl'); if (bl) bl.onchange = () => { c.blender = bl.checked; save(); };
  const pin = el.querySelector('.pin'); if (pin) pin.onchange = () => { c.pinModel = pin.checked; save(); };
  const maxt = el.querySelector('.maxt'); if (maxt) maxt.oninput = () => { c.maxTokens = maxt.value; save(); };
  const clr = el.querySelector('.clear'); if (clr) clr.onclick = () => { if (confirm('Clear this chat?')) { c.messages = []; save(); renderMsgs(el, c); } };
  const dup = el.querySelector('.dup'); if (dup) dup.onclick = () => addCard('chat', { ...structuredClone(c), id: undefined, title: c.title + ' (copy)', showOpts: false }, nextTo(c));
  const ex = el.querySelector('.export'); if (ex) ex.onclick = () => download(`${c.title}.md`, c.messages.map(m => `## ${m.role}\n\n${m.shown ?? m.content}`).join('\n\n'), 'text/markdown');
}

// ---------- chat + flows ----------
function expandPrompt(text, c) {
  let out = text;
  const m = text.match(/^\/([\w-]+)\s*/);
  if (m) {
    const sk = allSkills().find(s => s.name.toLowerCase() === m[1].toLowerCase());
    if (sk) out = sk.text + '\n\n' + text.slice(m[0].length);
  }
  const ctx = [];
  for (const k of canvas().cards) {
    if (k.id === c.id || !text.includes('@' + k.title)) continue;
    if (k.type === 'note') ctx.push(`--- Note "${k.title}" ---\n${k.text || ''}`);
    else if (k.type === 'chat') ctx.push(`--- Chat "${k.title}" ---\n` + k.messages.filter(x => !x.error).map(x => `${x.role}: ${x.shown ?? x.content}`).join('\n\n'));
    else if (k.type === 'html') ctx.push(`--- Card "${k.title}" (HTML) ---\n${k.code || ''}`);
    else if (k.type === 'web') ctx.push(`--- Web page "${k.title}" ---\n${k.url || ''}`);
  }
  return ctx.length ? `${out}\n\nContext:\n${ctx.join('\n\n')}` : out;
}

async function sendChat(c, text, hops = 0, replyTo = null) {
  const expanded = expandPrompt(text, c);
  c.messages.push({ role: 'user', content: expanded, shown: expanded === text ? undefined : text });
  return runTurn(c, hops, replyTo);
}
function retry(c) {
  while (c.messages.length && c.messages.at(-1).role !== 'user') c.messages.pop();
  if (c.messages.length) runTurn(c, 0);
}
async function runTurn(c, hops, replyTo = null) {
  const cfg = providerCfg(c.provider);
  const fail = msg => { c.messages.push({ role: 'assistant', error: msg }); save(); refreshMsgs(c); };
  if (!cfg) return fail('Unknown provider. Pick one in the title bar.');
  if (!cfg.key && !cfg.noKey) return fail(`No API key for ${cfg.label}. Add it in Settings → Providers.`);
  if (!c.model) return fail('Type a model name in the title bar (or press ⟳ to load the list).');
  const history = c.messages.filter(m => !m.error).map(m => ({ role: m.role, content: m.content }));
  const reply = { role: 'assistant', content: '', pending: true, model: c.model, at: Date.now() };
  c.messages.push(reply);
  const ctrl = new AbortController();
  running.set(c.id, ctrl);
  rerenderCard(c); renderAgents();
  try {
    if (usesComputer(c) && c.provider !== 'local') await computerTurn(c, cfg, history, reply, ctrl.signal);
    else await streamChat(cfg, { model: c.model, messages: history, system: systemFor(c), temperature: c.temperature, maxTokens: c.maxTokens,
      extra: c.provider === 'local' ? { permission_mode: c.permissions || undefined, cwd: c.cwd || undefined, ...(usesComputer(c) ? { computer: true, computer_mode: S.settings.computerMode } : {}) } : undefined },
      t => { reply.content += t; refreshMsgs(c); }, ctrl.signal);
  } catch (e) {
    if (e.name !== 'AbortError') { reply.error = e.message; delete reply.content; }
  } finally {
    delete reply.pending;
    running.delete(c.id);
    if (document.hidden || selected !== c.id) c.unread = true;
    save();
    rerenderCard(c); renderAgents();
  }
  if (!reply.error && reply.content) {
    if (S.settings.readAloud) speak(reply.content);
    if (S.settings.notify && document.hidden && window.Notification?.permission === 'granted') {
      const n = new Notification(`${c.title} is done`, { body: speakable(reply.content).slice(0, 140) });
      n.onclick = () => { window.focus(); const cv = findCard(c.id)[1]; if (cv) jumpTo(c, cv); };
    }
  }
  const wanted = !reply.error && reply.content && parseSkillRequest(reply.content, autoSkills().map(k => k.name));
  const blocks = !reply.error && c.blender ? blenderBlocks(reply.content) : [];
  if (blocks.length) runBlender(c, blocks, hops);
  else if (wanted) {
    if (hops >= S.settings.flowMaxHops) toast('Skill not loaded: too many steps in a row (limit in Settings → Flows & agents).');
    else deliver(c, `Skill "${wanted}" loaded. Its instructions:\n\n${autoSkills().find(k => k.name === wanted).text}\n\nNow carry on with the request.`, hops + 1);
  } else if (!reply.error && reply.content) { runFlow(c, reply.content, hops); runTeam(c, reply.content, hops); }
  for (const g of !reply.error && reply.content ? parseGoalsDone(reply.content, S.goals) : []) { g.done = true; save(); toast(`Goal done: ${g.text}`); }
  // A task's result goes back to the agent that asked for it.
  const asker = replyTo && findCard(replyTo)[0];
  if (asker) deliver(asker, `Result of your task from "${c.title}":\n\n${reply.error ? '(it failed: ' + reply.error + ')' : reply.content}`, hops + 1);
  const next = inbox.get(c.id)?.shift();
  if (next) sendChat(c, next.text, next.hops, next.replyTo);
}

// Computer control (desktop app): the chat's AI sees the screen and uses the mouse and keyboard.
const usesComputer = c => S.settings.computerUse && c.computer;
async function computerTurn(c, cfg, history, reply, signal) {
  const local = providerCfg('local');
  const computer = bridgeComputer(local.base, local.key, S.settings.computerMode);
  const log = (t, action) => { reply.content += (reply.content ? '\n\n' : '') + (action ? `*${t}*` : t); refreshMsgs(c); };
  const o = { base: cfg.base, key: cfg.key, model: c.model, messages: history, system: systemFor(c), maxTokens: c.maxTokens, maxSteps: S.settings.computerMaxSteps, computer, log, signal };
  try {
    if (cfg.kind === 'anthropic') await anthropicComputerTurn(o);
    else if (cfg.id === 'openai') await openaiComputerTurn(o);
    else throw new Error('Computer control works with Claude (Anthropic key, or My subscriptions → claude) and GPT (OpenAI key).');
  } finally { computer.end(); }
}

// A message for a chat that is still answering waits its turn instead of being lost.
const inbox = new Map();
function deliver(t, text, hops, replyTo = null) {
  if (!running.has(t.id)) return sendChat(t, text, hops, replyTo);
  if (!inbox.has(t.id)) inbox.set(t.id, []);
  inbox.get(t.id).push({ text, hops, replyTo });
}

function teamPeers(c) {
  const cv = findCard(c.id)[1];
  return S.settings.agentsTalk && cv ? cv.cards.filter(k => k.type === 'chat' && k.id !== c.id) : [];
}
function systemFor(c) {
  const peers = teamPeers(c);
  const team = S.settings.agentsTalk ? teamPrompt(c.title, peers.map(p => ({ title: p.title, label: (providerCfg(p.provider)?.label || p.provider) + (p.model ? ', ' + p.model : '') }))) : '';
  return [c.system, team, skillsPrompt(autoSkills()), usesComputer(c) && COMPUTER_PROMPT, c.blender && BLENDER_PROMPT, S.settings.goalsToAgents && goalsPrompt(S.goals, monthKey())].filter(Boolean).join('\n\n');
}

// ---------- skills & plugins ----------
const allSkills = () => [...S.skills, ...S.plugins.filter(p => p.enabled).flatMap(p => p.skills.map(k => ({ ...k, plugin: p.name })))];
const autoSkills = () => allSkills().filter(k => k.auto && k.text);
function installPlugin(raw, { quiet } = {}) {
  const p = validatePlugin(raw);
  const old = S.plugins.findIndex(x => x.id === p.id);
  if (old >= 0) S.plugins[old] = { ...p, enabled: S.plugins[old].enabled }; else S.plugins.push({ ...p, enabled: true });
  save(); applyAppearance();
  if (!quiet) toast(`Plugin "${p.name}" ${old >= 0 ? 'updated' : 'installed'}.`);
  return p;
}
function openPluginPicker() {
  const items = S.plugins.filter(p => p.enabled).flatMap(p => [
    ...p.agents.map(a => ({ label: `💬 ${a.title}`, hint: p.name, add: () => addCard('chat', { title: a.title, system: a.system, ...(a.provider && providerCfg(a.provider) ? { provider: a.provider, model: a.model || '' } : {}) }) })),
    ...p.cards.map(k => ({ label: `🧩 ${k.title}`, hint: p.name, add: () => addWidget(k.title, k.html) })),
  ]);
  if (!items.length) return openSettings('plugins'), toast('No agents or cards from plugins yet: install or turn on a plugin first.');
  const sheet = openModal(`<h2>Add from plugins</h2><div class="palette"><ul>${items.map((i, n) => `<li data-n="${n}">${esc(i.label)} <small>${esc(i.hint)}</small></li>`).join('')}</ul></div>
    <p><button class="add-all">Add every agent from a plugin…</button> <button class="close">Close</button></p>`);
  sheet.querySelector('ul').onclick = e => { const li = e.target.closest('li'); if (li) { closeModal(); items[+li.dataset.n].add(); } };
  sheet.querySelector('.close').onclick = closeModal;
  sheet.querySelector('.add-all').onclick = async () => {
    const withAgents = S.plugins.filter(p => p.enabled && p.agents.length);
    const name = await ask(`Which plugin? (${withAgents.map(p => p.name).join(', ')})`, withAgents[0]?.name || '');
    const p = withAgents.find(x => x.name.toLowerCase() === (name || '').trim().toLowerCase());
    if (!p) return name && toast('No such plugin with agents.');
    let at = viewCenter();
    for (const a of p.agents) { const c = addCard('chat', { title: a.title, system: a.system, ...(a.provider && providerCfg(a.provider) ? { provider: a.provider, model: a.model || '' } : {}) }, at); at = nextTo(c); }
    if (!S.settings.agentsTalk) { S.settings.agentsTalk = true; save(); toast('Turned on "agents can message each other" so the team can work together.'); }
  };
}
const MAX_AGENTS = 12; // per canvas, so a lead agent can't flood it
function runTeam(from, text, hops) {
  if (!S.settings.agentsTalk) return;
  const cv = findCard(from.id)[1];
  parseSpawns(text).forEach((s, i) => {
    if (cv.cards.some(k => k.title.toLowerCase() === s.title.toLowerCase())) return;
    if (cv.cards.filter(k => k.type === 'chat').length >= MAX_AGENTS) return toast(`Not creating "${s.title}": a canvas holds at most ${MAX_AGENTS} agents.`);
    addCard('chat', { title: s.title, system: s.system, provider: from.provider, model: from.model, permissions: from.permissions, cwd: from.cwd },
      { x: from.x + i * (CARD_SIZE.chat[0] + 40), y: from.y + from.h + 80 }, cv, { quiet: true });
    toast(`"${from.title}" created a new agent: ${s.title}`);
  });
  const peers = teamPeers(from);
  const msgs = parseAgentMessages(text, peers.map(p => p.title));
  if (!msgs.length) return;
  if (hops >= S.settings.flowMaxHops) return toast(`Agents stopped after ${hops} messages in a row (limit in Settings → Flows & agents).`);
  for (const m of msgs) {
    const to = peers.find(p => p.title === m.to);
    if (m.task) deliver(to, `Task from "${from.title}":\n\n${m.text}`, hops + 1, from.id);
    else deliver(to, `Message from "${from.title}":\n\n${m.text}`, hops + 1);
  }
}

// ---------- read aloud ----------
// Two kinds of voice: this computer's own (Settings → Speech in Windows, Spoken Content on a Mac),
// or a downloaded Piper voice that you import into Mosaic (spoken offline by the bridge).
let audio = null;
// ElevenLabs: your own API key; the voices are the ones in your ElevenLabs account ("My Voices").
async function eleven(path, init = {}) {
  const key = S.providers.elevenlabs?.key;
  if (!key) throw new Error('Add your ElevenLabs API key in Settings → Voice.');
  const r = await fetch('https://api.elevenlabs.io/v1' + path, { ...init, headers: { ...init.headers, 'xi-api-key': key } });
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(`ElevenLabs: ${j.detail?.message || j.detail?.status || (typeof j.detail === 'string' ? j.detail : '') || 'HTTP ' + r.status}`); }
  return r;
}
const speaking = () => window.speechSynthesis?.speaking || (audio && !audio.paused);
function stopSpeaking() { window.speechSynthesis?.cancel(); audio?.pause(); audio = null; }
async function speak(text) {
  stopSpeaking();
  const st = S.settings, t = speakable(text);
  if (st.ttsEngine === 'piper' || st.ttsEngine === 'eleven') {
    if (!(st.ttsEngine === 'piper' ? st.piperVoice : st.elevenVoice)) return toast('Pick a voice in Settings → Voice.');
    try {
      const r = st.ttsEngine === 'piper' ? await bridgeFetch('/voices/speak', { name: st.piperVoice, text: t, speed: st.ttsRate, speaker: st.piperSpeaker }) : await eleven(`/text-to-speech/${encodeURIComponent(st.elevenVoice)}`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        // ElevenLabs allows speed 0.7–1.2 only.
        body: JSON.stringify({ text: t.slice(0, 5000), model_id: st.elevenModel || 'eleven_multilingual_v2', voice_settings: { speed: Math.min(Math.max(st.ttsRate, 0.7), 1.2) } }) });
      const a = audio = new Audio(URL.createObjectURL(await r.blob()));
      a.volume = st.ttsVolume; a.onended = () => URL.revokeObjectURL(a.src);
      await a.play();
    } catch (e) { toast('Could not read aloud: ' + e.message); }
    return;
  }
  if (!window.speechSynthesis) return toast('This computer has no text-to-speech.');
  const u = new SpeechSynthesisUtterance(t);
  const v = speechSynthesis.getVoices().find(v => v.name === st.ttsVoice);
  if (v) u.voice = v; else if (st.voiceLanguage) u.lang = st.voiceLanguage;
  Object.assign(u, { rate: st.ttsRate, pitch: st.ttsPitch, volume: st.ttsVolume });
  speechSynthesis.speak(u);
}

async function fillPiperList(sheet) {
  const box = sheet.querySelector('.piper-list'), st = S.settings;
  let voices;
  try { voices = (await (await bridgeFetch('/voices')).json()).voices; }
  catch (e) { box.innerHTML = `<p class="hint">${esc(e.message)}</p>`; return; }
  if (!sheet.contains(box)) return;
  box.innerHTML = voices.length ? voices.map(v => `<div class="row pv"><label><input type="radio" name="pv" value="${esc(v.name)}" ${v.name === st.piperVoice ? 'checked' : ''}> ${esc(v.name)} <span class="hint">${esc(v.language)}${v.speakers > 1 ? ` · ${v.speakers} speakers` : ''}</span></label>
      <span>${v.speakers > 1 && v.name === st.piperVoice ? `Speaker <input type="number" class="pv-speaker" min="0" max="${v.speakers - 1}" value="${st.piperSpeaker}" style="width:70px"> ` : ''}<button class="pv-del" data-name="${esc(v.name)}" aria-label="Delete ${esc(v.name)}">🗑</button></span></div>`).join('')
    : '<p class="hint">No downloaded voices yet. Import one below.</p>';
  box.onchange = e => {
    if (e.target.name === 'pv') { st.piperVoice = e.target.value; st.piperSpeaker = 0; save(); fillPiperList(sheet); }
    if (e.target.matches('.pv-speaker')) { st.piperSpeaker = Number(e.target.value) || 0; save(); }
  };
  box.onclick = async e => {
    const b = e.target.closest('.pv-del'); if (!b || !confirm(`Delete the voice "${b.dataset.name}"?`)) return;
    try { await bridgeFetch('/voices/delete', { name: b.dataset.name }); if (st.piperVoice === b.dataset.name) { st.piperVoice = ''; save(); } } catch (err) { toast(err.message); }
    fillPiperList(sheet);
  };
}

// ---------- widgets ----------
// Every widget is a live card marked as a widget, so Organize keeps them all together.
function addWidget(title, code, w, h) { return addCard('html', { title, code, w, h, widget: true }); }
const handyCard = t => CATALOG.find(p => p.id === 'handy-cards').cards.find(k => k.title === t).html;
function renderMyWidgets() {
  $('#my-widgets').innerHTML = S.widgets.map(w => `<div class="mine" data-w="${w.id}"><button class="name" title="Add ${esc(w.name)} to the canvas">${esc(w.name)}</button><button class="w-edit" title="Edit ${esc(w.name)}" aria-label="Edit ${esc(w.name)}">✎</button></div>`).join('');
}
$('#my-widgets').onclick = e => {
  const w = S.widgets.find(x => x.id === e.target.closest('[data-w]')?.dataset.w); if (!w) return;
  if (e.target.closest('.w-edit')) openWidgetDesigner(w); else addWidget(w.name, w.html, 360, 300);
};
const WIDGET_PROMPT = `You build small widgets for a dashboard. Answer with ONE complete, self-contained HTML file in a single \`\`\`html code block and nothing else.
Rules: inline CSS and JavaScript only, no external files, fonts or libraries. It is shown in a small card (about 360×300 px) that can be resized, so use the full width and height and adapt. Clean, modern, readable design (system font, good spacing, soft colors) unless asked otherwise. It runs in a sandbox: it can't save data between visits and has no cookies; it can fetch public APIs that allow it (CORS) without keys, e.g. Open-Meteo. Make it work right away with sensible defaults.`;
const htmlBlock = text => codeBlocks(text).find(x => x.lang === 'html' || x.lang === '');
// Design your own: describe it and let an AI build it, or write the HTML yourself; see it live, then save or add it.
function openWidgetDesigner(w = null) {
  const st = S.settings;
  const prov = st.widgetProvider || st.defaultProvider, model = st.widgetModel ?? (prov === st.defaultProvider ? st.defaultModel : '');
  const sheet = openModal(`<h2>${w ? 'Edit widget' : 'Design your own widget'}</h2>
    <div class="row"><label>Name</label><input class="wd-name" value="${esc(w?.name || '')}" placeholder="e.g. Bitcoin price, Water tracker, Quote of the day"></div>
    <div class="row"><label>Describe it</label><textarea class="wd-ask" rows="3" placeholder="e.g. A water tracker: 8 glasses I can tap, a progress ring, blue and calm."></textarea></div>
    <div class="row three"><label>Built by</label><select class="wd-prov">${providerList().map(p => `<option value="${esc(p.id)}" ${p.id === prov ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select><input class="wd-model" value="${esc(model)}" placeholder="model"><button class="primary wd-build">${w ? 'Change with AI' : 'Build with AI'}</button></div>
    <div class="wd-split"><textarea class="wd-code" spellcheck="false" placeholder="…or write or paste HTML here">${esc(w?.html || '')}</textarea><iframe class="wd-prev" sandbox="allow-scripts allow-forms allow-modals" title="Preview"></iframe></div>
    <p class="hint wd-status">The preview updates as you type. Your widgets appear in the sidebar under Widgets.</p>
    <p><button class="primary wd-save">Save widget</button> <button class="wd-add">Save and add to canvas</button> ${w ? '<button class="wd-del">Delete</button>' : ''} <button class="wd-cancel">Cancel</button></p>`);
  sheet.classList.add('wide');
  const $s = q => sheet.querySelector(q), code = $s('.wd-code'), prev = $s('.wd-prev'), status = t => { $s('.wd-status').textContent = t; };
  let timer; const preview = () => { clearTimeout(timer); timer = setTimeout(() => { prev.srcdoc = code.value; }, 300); };
  code.oninput = preview; prev.srcdoc = code.value;
  let ctrl = null;
  $s('.wd-build').onclick = async () => {
    if (ctrl) return ctrl.abort();
    const want = $s('.wd-ask').value.trim(); if (!want) return $s('.wd-ask').focus();
    const id = $s('.wd-prov').value, cfg = providerCfg(id), m = $s('.wd-model').value.trim();
    Object.assign(st, { widgetProvider: id, widgetModel: m }); save();
    if (!cfg || (!cfg.key && !cfg.noKey)) return status('Add a key for that AI in Settings → Providers first.');
    if (!m) return status('Type a model name first.');
    const btn = $s('.wd-build'), label = btn.textContent; btn.textContent = 'Stop'; ctrl = new AbortController();
    const msg = code.value.trim() ? `Here is my widget:\n\`\`\`html\n${code.value}\n\`\`\`\nChange it: ${want}` : `Build this widget: ${want}`;
    let out = ''; status('Building…');
    try {
      await streamChat(cfg, { model: m, system: WIDGET_PROMPT, messages: [{ role: 'user', content: msg }] }, t => {
        out += t; const b = htmlBlock(out); if (b) code.value = b.code;
        status(`Building… ${out.length} characters`);
      }, ctrl.signal);
      const b = htmlBlock(out);
      if (b) { code.value = b.code; prev.srcdoc = b.code; status('Done. Try it in the preview, then save it, or describe a change and press the button again.'); }
      else status('The AI did not send HTML. Try again or describe it differently.');
      if (!$s('.wd-name').value.trim()) $s('.wd-name').value = want.split(/[.:,\n]/)[0].slice(0, 40);
    } catch (e) { status(e.name === 'AbortError' ? 'Stopped.' : 'Could not build it: ' + e.message); }
    ctrl = null; btn.textContent = label;
  };
  const store = () => {
    const name = $s('.wd-name').value.trim(), html = code.value.trim();
    if (!name) { $s('.wd-name').focus(); status('Give your widget a name.'); return false; }
    if (!html) { status('There is no widget yet: describe it and press Build with AI, or write HTML.'); return false; }
    if (w) Object.assign(w, { name, html }); else S.widgets.push(w = { id: uid(), name, html });
    save(); renderMyWidgets(); return true;
  };
  $s('.wd-save').onclick = () => { if (store()) { closeModal(); toast(`Saved "${w.name}" under Widgets.`); } };
  $s('.wd-add').onclick = () => { if (store()) { closeModal(); addWidget(w.name, w.html, 360, 300); } };
  $s('.wd-cancel').onclick = () => { ctrl?.abort(); closeModal(); };
  if (w) $s('.wd-del').onclick = () => { if (confirm(`Delete the widget "${w.name}"? Cards already on the canvas stay.`)) { S.widgets = S.widgets.filter(x => x !== w); save(); renderMyWidgets(); closeModal(); } };
  (w ? code : $s('.wd-ask')).focus();
}

// ---------- newer models ----------
// Moves chats, quick agents and the default model to a newer version of the same model when one comes out.
async function modelCatalog(id) {
  const cfg = providerCfg(id);
  if (id === 'local' || !cfg?.key) { // subscriptions (and providers without a key): OpenRouter's public list, spelled its own way
    const r = await fetch('https://openrouter.ai/api/v1/models');
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return { names: ((await r.json()).data || []).map(m => m.id), rename: true };
  }
  return { names: await listModels(cfg), rename: false };
}
// "codex:gpt-6.3-astra" → "6.3", "claude-opus-5-5" → "5.5": how the version appears in a button's name.
const shownVersion = m => versionOf(m.split(/[:/]/).pop())?.version.join('.') || '\u0000';
async function upgradeModels(asked = false) {
  if (!asked && (!consent().models || needsAcceptance())) return;
  const users = [ // everything that names a model: [provider, read, write]
    ...S.canvases.flatMap(cv => cv.cards.filter(c => c.type === 'chat' && !c.pinModel && c.model).map(c => [c.provider, () => c.model, m => { c.model = m; }])),
    ...S.settings.quickAgents.filter(q => q.model).map(q => [q.provider, () => q.model, m => { q.label = q.label.replace(shownVersion(q.model), shownVersion(m)); q.model = m; }]),
    ...(S.settings.defaultModel ? [[S.settings.defaultProvider, () => S.settings.defaultModel, m => { S.settings.defaultModel = m; }]] : []),
  ];
  const catalogs = new Map(), changes = new Map();
  for (const [prov, get, set] of users) {
    if (!catalogs.has(prov)) catalogs.set(prov, modelCatalog(prov).catch(() => null)); // offline or no list: skip quietly
    const cat = await catalogs.get(prov);
    const next = cat && newerModel(get(), cat.names, { rename: cat.rename });
    if (!next) continue;
    const key = `${get()} → ${next}`;
    changes.set(key, (changes.get(key) || 0) + 1);
    set(next);
  }
  if (!changes.size) { if (asked) toast('All your models are the newest versions.'); return; }
  save(); render();
  for (const [k, n] of changes) toast(`New model: ${k} (${n} place${n > 1 ? 's' : ''}).`);
}
setInterval(upgradeModels, 6 * 3600 * 1000);

// ---------- app updates (desktop app) ----------
// The app checks GitHub for new versions itself; this shows a bar when one is ready, and the status in Settings → Data.
const updateApi = async action => { try { return await (await bridgeFetch('/update', { action })).json(); } catch { return null; } };
let updateHidden = null; // the version you pressed "Later" for, this session
const UPDATE_TEXT = {
  idle: 'Not checked yet.', checking: 'Checking for updates…', latest: 'You have the newest version.',
  downloading: u => `Downloading Mosaic ${u.version}… ${u.percent}%`, ready: u => `Mosaic ${u.version} is downloaded and ready.`,
  available: u => `Mosaic ${u.version} is available.`, error: u => `Could not check for updates: ${u.error}`,
};
async function pollUpdate(fromButton = false) {
  const u = await updateApi('status');
  const box = $('#modal:not([hidden]) .up-status');
  if (box && u) { const t = UPDATE_TEXT[u.state]; box.textContent = `You have Mosaic ${u.current}. ${typeof t === 'function' ? t(u) : t || ''}`; }
  if (!u || !(u.state === 'ready' || u.state === 'available') || updateHidden === u.version) { if (!fromButton) $('#update-bar').hidden = true; return; }
  const bar = $('#update-bar');
  bar.innerHTML = u.state === 'ready'
    ? `Mosaic ${esc(u.version)} is ready. <button class="primary up-go">Restart to update</button> <button class="up-later">Later</button>`
    : `Mosaic ${esc(u.version)} is available. <button class="primary up-dl">Download</button> <button class="up-later">Later</button>`;
  bar.hidden = false;
  bar.querySelector('.up-later').onclick = () => { updateHidden = u.version; bar.hidden = true; };
  const go = bar.querySelector('.up-go'); if (go) go.onclick = () => { saveNow(); bar.textContent = 'Restarting…'; updateApi('install'); };
  const dl = bar.querySelector('.up-dl'); if (dl) dl.onclick = () => window.open(u.page, '_blank', 'noopener');
}
if (providerCfg('local')?.key) { setTimeout(pollUpdate, 12000); setInterval(pollUpdate, 10 * 60 * 1000); }

// ---------- privacy & legal ----------
// Acceptance of the terms and the choices about optional connections are stored on this device only,
// with the version and the time, and asked again whenever TERMS_VERSION changes.
const TERMS_VERSION = '2026-12-17';
const DOCS = { TERMS: 'Terms of Service', PRIVACY: 'Privacy Policy', 'THIRD-PARTIES': 'Third-party services', 'DATA-PROCESSING': 'For business customers' };
const isDesktop = () => !!providerCfg('local')?.key;
const consent = () => S.legal?.choices || {};
const needsAcceptance = () => S.legal?.accepted?.version !== TERMS_VERSION;
let wiped = false; // after "Delete all my data", nothing may be saved again
async function docHtml(name) {
  try {
    const r = await fetch(`legal/${name}.md`); if (!r.ok) throw new Error();
    // links between the documents become plain names (they are all listed in the same place)
    return md((await r.text()).replace(/\[([^\]]+)\]\(([A-Z-]+)\.md\)/g, '**$1**'));
  } catch { return '<p class="hint">Could not load this document. It is also in the legal folder of the Mosaic code on GitHub.</p>'; }
}
function setChoices(models, updates) {
  S.legal = { ...S.legal, choices: { models: !!models, updates: !!updates, version: TERMS_VERSION, at: new Date().toISOString() } };
  saveNow(); scheduleUpdateChecks(); // a consent record is saved at once, not a moment later
}
function openGate() {
  const c = consent();
  const sheet = openModal(`<h2>${S.legal?.accepted ? 'Our terms have changed' : 'Welcome to Mosaic'}</h2>
    <div class="gate-points"><p><b>Your data stays on this device.</b> No account, no cookies, no tracking, no analytics. Mosaic has no server and never receives your chats or keys.</p>
    <p><b>Chats go straight to the AI services you choose</b>, under their own terms. Mosaic never uses your data to train AI.</p></div>
    ${Object.entries(DOCS).map(([k, l]) => `<details class="doc" data-doc="${k}"><summary>${l}</summary><div class="md doc-body"><p class="hint">Loading…</p></div></details>`).join('')}
    <label class="gate-accept"><input type="checkbox" class="g-terms"> I have read and accept the <b>Terms of Service</b> and the <b>Privacy Policy</b> (version ${TERMS_VERSION}).</label>
    <h3>Optional connections</h3>
    <p class="hint">Mosaic works fully without these. You can change them any time in Settings → Privacy.</p>
    <label class="gate-opt"><input type="checkbox" class="g-models" ${c.models ? 'checked' : ''}> <span><b>Check for newer AI models</b> (sends your IP address to OpenRouter and to your AI providers, every 6 hours; no chat content)</span></label>
    ${isDesktop() ? `<label class="gate-opt"><input type="checkbox" class="g-updates" ${c.updates ? 'checked' : ''}> <span><b>Check for app updates</b> (sends your IP address and app version to GitHub, every 4 hours)</span></label>` : ''}
    <p class="gate-err hint" style="color:#cf222e" hidden>Please accept the terms first: tick the box above.</p>
    <div class="gate-btns"><button class="primary g-all">Allow optional connections</button><button class="primary g-none">Only what's needed</button><button class="g-save">Save my selection</button></div>`);
  sheet.classList.add('gate');
  sheet.querySelectorAll('details.doc').forEach(d => d.addEventListener('toggle', async () => { if (d.open && !d._loaded) { d._loaded = true; d.querySelector('.doc-body').innerHTML = await docHtml(d.dataset.doc); } }));
  const done = (models, updates) => {
    if (!sheet.querySelector('.g-terms').checked) { sheet.querySelector('.gate-err').hidden = false; sheet.querySelector('.g-terms').focus(); return; }
    S.legal = { ...S.legal, accepted: { version: TERMS_VERSION, at: new Date().toISOString() } };
    setChoices(models, updates);
    closeModal(); afterGate();
  };
  sheet.querySelector('.g-all').onclick = () => done(true, isDesktop());
  sheet.querySelector('.g-none').onclick = () => done(false, false);
  sheet.querySelector('.g-save').onclick = () => done(sheet.querySelector('.g-models').checked, sheet.querySelector('.g-updates')?.checked);
}
function afterGate() {
  if (!Object.values(S.providers).some(p => p.key) && !S.custom.length && !S.canvases.some(c => c.cards.length)) setTimeout(() => openSettings('providers'), 200);
  scheduleUpdateChecks();
  setTimeout(upgradeModels, 5000);
}
// App updates and model checks run only with consent (a button press asks once, which counts as asking).
let updateTimer = 0;
function scheduleUpdateChecks() {
  clearInterval(updateTimer);
  if (!isDesktop() || !consent().updates || needsAcceptance()) return;
  setTimeout(() => updateApi('check'), 8000);
  updateTimer = setInterval(() => updateApi('check'), 4 * 3600 * 1000);
}
function openDoc(name) {
  const sheet = openModal(`<p><button class="doc-back">← Back to Settings</button></p><div class="md doc-body"><p class="hint">Loading…</p></div>`);
  sheet.querySelector('.doc-back').onclick = () => openSettings('privacy');
  docHtml(name).then(h => { sheet.querySelector('.doc-body').innerHTML = h; });
}
// Everything Mosaic stored, as one file: workspace, settings, keys, acceptance record and choices.
function exportAll() {
  download(`mosaic-all-my-data-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify({ ...S, exported: new Date().toISOString(), note: 'All data Mosaic stored on this device, including API keys. Keep this file private.' }, null, 2));
}
async function deleteAll() {
  const desk = isDesktop();
  if (!confirm(`Delete ALL your Mosaic data on this device?\n\nThis removes every canvas, chat, note, widget, goal, skill, plugin, setting, API key and your privacy choices${desk ? ', your imported voices, and what websites in web cards stored in the app' : ''}. It cannot be undone.\n\nTip: press "Export all my data" first if you want a copy.`)) return;
  if (desk) { try { await bridgeFetch('/privacy/delete'); } catch (e) { if (!confirm(`Some files could not be deleted (${e.message}). Delete the rest anyway?`)) return; } }
  wiped = true; clearTimeout(saveTimer);
  try { localStorage.removeItem(STORE); sessionStorage.clear(); } catch {}
  const key = desk && providerCfg('local').key;
  history.replaceState(null, '', location.pathname + (key ? '#bridge=' + key : ''));
  location.reload(); // start fresh: the welcome screen asks again (a change after # alone would not reload)
}

// ---------- monthly goals ----------
let goalsMonth = monthKey();
function openGoals(month = goalsMonth) {
  goalsMonth = month;
  const [y, m] = month.split('-').map(Number), shift = n => monthKey(new Date(y, m - 1 + n, 1));
  const list = S.goals.filter(g => g.month === month);
  const sheet = openModal(`<h2>Monthly goals</h2>
    <div class="prow"><button class="g-prev" aria-label="Previous month">‹</button><b style="flex:1;text-align:center">${new Date(y, m - 1, 1).toLocaleDateString([], { month: 'long', year: 'numeric' })}</b><button class="g-next" aria-label="Next month">›</button></div>
    ${list.length ? list.map(g => `<div class="row pv" data-g="${g.id}"><label><input type="checkbox" class="g-done" ${g.done ? 'checked' : ''}> <span style="${g.done ? 'text-decoration:line-through;color:var(--muted)' : ''}">${esc(g.text)}</span></label>
      <span>${g.done ? '' : '<button class="g-work">Work on it</button>'}<button class="g-del" aria-label="Delete goal">✕</button></span></div>`).join('') : '<p class="hint">No goals for this month yet.</p>'}
    <form class="g-add prow"><input placeholder="New goal, e.g. Launch my website" aria-label="New goal" style="flex:1"><button class="primary">Add</button></form>
    <div class="row"><label>Agents can read this month's goals</label><input type="checkbox" class="g-agents" ${S.settings.goalsToAgents ? 'checked' : ''}></div>
    <p class="hint">Every chat sees this month's goals and helps with them when it fits. <b>Work on it</b> gives a goal to a chat as a task: it makes a plan and does what it can right away (with its tools, Blender or computer control, if you turned those on for it). When an agent finishes a goal, it ticks it off here.</p>
    <p><button class="close">Close</button></p>`);
  const again = () => openGoals(month);
  sheet.querySelector('.g-prev').onclick = () => openGoals(shift(-1));
  sheet.querySelector('.g-next').onclick = () => openGoals(shift(1));
  sheet.querySelector('.close').onclick = closeModal;
  sheet.querySelector('.g-agents').onchange = e => { S.settings.goalsToAgents = e.target.checked; save(); };
  sheet.querySelector('.g-add').onsubmit = e => { e.preventDefault(); const t = e.target.querySelector('input').value.trim(); if (t) { S.goals.push({ id: uid(), month, text: t, done: false }); save(); again(); } };
  sheet.querySelector('.g-add input').focus();
  sheet.onclick = e => {
    const id = e.target.closest('[data-g]')?.dataset.g, g = S.goals.find(x => x.id === id);
    if (!g) return;
    if (e.target.matches('.g-del')) { S.goals = S.goals.filter(x => x !== g); save(); again(); }
    if (e.target.matches('.g-work')) { closeModal(); workOnGoal(g); }
  };
  sheet.onchange = e => { const g = S.goals.find(x => x.id === e.target.closest('[data-g]')?.dataset.g); if (g && e.target.matches('.g-done')) { g.done = e.target.checked; save(); again(); } };
}
// The selected chat takes the goal; with none selected, a new chat named after the goal does.
function workOnGoal(g) {
  let c = findCard(selected)[0];
  if (c?.type !== 'chat') c = addCard('chat', { title: `Goal: ${g.text.slice(0, 40)}` });
  sendChat(c, `Help me reach this month's goal: "${g.text}".\nMake a short plan, then do every part you can do right now yourself. Tell me what I need to do for the rest. When the goal is completely done, write "@@goal done: ${g.text}".`);
}

// ---------- send later ----------
function checkScheduled() {
  const due = S.scheduled.filter(x => x.at <= Date.now());
  if (!due.length) return;
  S.scheduled = S.scheduled.filter(x => !due.includes(x));
  save();
  for (const x of due) { const c = findCard(x.card)[0]; if (c) deliver(c, x.text, 0); }
}
setInterval(checkScheduled, 15000);

// ---------- voice typing ----------
let dictation = null; // { card, stop }
async function toggleDictation(c) {
  if (dictation) {
    const d = dictation; dictation = null; rerenderCard(d.card);
    return finishDictation(d.card, await d.stop());
  }
  try {
    dictation = { card: c, stop: await startRecording() };
    rerenderCard(c);
    toast('Listening… click ⏺ or press Ctrl+M to stop.');
  } catch (e) { dictation = null; toast('Microphone not available: ' + e.message); }
}
async function finishDictation(c, blob) {
  const st = S.settings, cfg = providerCfg(st.voiceProvider);
  if (!cfg) return toast('Pick an AI for voice typing in Settings → Voice.');
  if (!cfg.key && !cfg.noKey) return toast(`Voice typing uses ${cfg.label}: add its key in Settings → Providers, or pick another AI in Settings → Voice.`);
  toast('Transcribing…');
  try {
    let text = await transcribe(cfg, blob, st.voiceModel, st.voiceLanguage);
    if (!text) return toast('I didn\'t hear anything.');
    if (st.voiceCleanup) text = await cleanText(text, c);
    text = applyDictionary(text, st.dictionary);
    const ta = cardDom(c.id)?.querySelector('.composer textarea');
    if (!ta) return;
    ta.value = (ta.value.trim() ? ta.value.trimEnd() + ' ' : '') + text;
    ta.dispatchEvent(new Event('input')); ta.focus();
    if (st.voiceAutoSend) ta.form.requestSubmit();
  } catch (e) { toast('Voice typing failed: ' + e.message.slice(0, 200)); }
}
async function cleanText(text, c) {
  const st = S.settings;
  const cfg = providerCfg(st.cleanupProvider || c.provider), model = st.cleanupProvider ? st.cleanupModel : c.model;
  if (!cfg || (!cfg.key && !cfg.noKey) || !model) return text; // no clean-up AI set up: keep the raw transcript
  let out = '';
  try { await streamChat(cfg, { model, messages: [{ role: 'user', content: cleanupPrompt(text, st.dictionary) }] }, t => { out += t; }); }
  catch (e) { toast('Clean-up skipped: ' + e.message.slice(0, 120)); return text; }
  return out.trim() || text;
}

function runFlow(from, text, hops) {
  const cv = findCard(from.id)[1]; if (!cv) return;
  const outs = cv.arrows.filter(a => a.from === from.id);
  if (!outs.length) return;
  if (hops >= S.settings.flowMaxHops) return toast(`Flow stopped after ${hops} hand-offs (limit in Settings → Flows).`);
  for (const a of outs) {
    const t = cv.cards.find(k => k.id === a.to); if (!t) continue;
    if (t.type === 'chat') {
      deliver(t, `${a.label ? a.label + '\n\n' : ''}Input from "${from.title}":\n\n${text}`, hops + 1);
    } else if (t.type === 'note') {
      t.text = `${t.text || ''}\n\n## From ${from.title} · ${new Date().toLocaleString()}\n\n${text}`.trim();
      rerenderCard(t);
    } else if (t.type === 'html') {
      const m = text.match(/```(?:html|svg)[^\n]*\n([\s\S]*?)```/i);
      if (m) { t.code = m[1]; rerenderCard(t); }
    } else if (t.type === 'web') {
      const m = text.match(/https?:\/\/[^\s)"'<>]+/);
      if (m) { t.url = m[0]; rerenderCard(t); }
    }
  }
  save();
}

// ---------- arrows ----------
function anchor(c, side) { return side === 'out' ? { x: c.x + c.w, y: c.y + c.h / 2 } : { x: c.x, y: c.y + c.h / 2 }; }
function curve(a, b) { const d = Math.max(60, Math.abs(b.x - a.x) / 2); return `M${a.x},${a.y} C${a.x + d},${a.y} ${b.x - d},${b.y} ${b.x},${b.y}`; }
// Each arrow is its own small drawing, so moving one card repaints only the arrows touching it.
const SVG = 'http://www.w3.org/2000/svg';
function placeArrow(el, a, b) {
  const d = Math.max(60, Math.abs(b.x - a.x) / 2), pad = 12;
  const x0 = Math.min(a.x, b.x - d) - pad, y0 = Math.min(a.y, b.y) - pad, x1 = Math.max(a.x + d, b.x) + pad, y1 = Math.max(a.y, b.y) + pad;
  const key = `${a.x},${a.y},${b.x},${b.y}`;
  if (el._key === key) return;
  el._key = key;
  Object.assign(el.style, { transform: `translate(${x0}px, ${y0}px)`, width: x1 - x0 + 'px', height: y1 - y0 + 'px' });
  el.firstChild.setAttribute('d', curve({ x: a.x - x0, y: a.y - y0 }, { x: b.x - x0, y: b.y - y0 }));
}
function drawArrows() {
  const g = $('#arrow-list'), cv = canvas(), byId = new Map(cv.cards.map(k => [k.id, k]));
  cv.arrows = cv.arrows.filter(a => byId.has(a.from) && byId.has(a.to));
  const tipOf = a => `${byId.get(a.from).title} → ${byId.get(a.to).title}${a.label ? ` (${a.label})` : ''}. Click to edit or remove.`;
  const same = g.children.length === cv.arrows.length && cv.arrows.every((a, i) => g.children[i]._a === a);
  if (!same) {
    g.innerHTML = '';
    for (const a of cv.arrows) {
      const el = document.createElementNS(SVG, 'svg'), p = document.createElementNS(SVG, 'path'), tip = document.createElementNS(SVG, 'title');
      el.setAttribute('class', 'arrow'); el._a = a;
      p.append(tip); el.append(p);
      p.onclick = e => openMenu(e.clientX, e.clientY, [
        ['✏️ Instruction for the next step…', async () => { const l = await ask('Text added before the hand-off (e.g. "Review this:")', a.label || ''); if (l !== null) { a.label = l.trim(); save(); drawArrows(); } }],
        ['🗑 Remove arrow', () => { cv.arrows = cv.arrows.filter(x => x !== a); save(); drawArrows(); }],
      ]);
      g.append(el);
    }
  }
  cv.arrows.forEach((a, i) => {
    const el = g.children[i], t = tipOf(a);
    placeArrow(el, anchor(byId.get(a.from), 'out'), anchor(byId.get(a.to), 'in'));
    if (el._tip !== t) { el._tip = t; el.firstChild.firstChild.textContent = t; }
  });
}
function startConnect(e, from) {
  e.stopPropagation(); e.preventDefault();
  const temp = $('#arrow-temp'), a = anchor(from, 'out');
  const move = ev => { const p = toWorld(ev.clientX, ev.clientY); temp.setAttribute('d', curve(a, p)); };
  const up = ev => {
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up);
    temp.setAttribute('d', '');
    const id = document.elementFromPoint(ev.clientX, ev.clientY)?.closest('.card')?.dataset.id;
    const cv = canvas();
    if (!id || id === from.id) return;
    if (cv.arrows.some(x => x.from === from.id && x.to === id)) return toast('Already connected.');
    cv.arrows.push({ id: uid(), from: from.id, to: id });
    save(); drawArrows();
    toast('Connected: when this card finishes, its answer flows on.');
  };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up);
}

// ---------- card ops ----------
function nextTo(c) { return { x: c.x + c.w + 60, y: c.y }; }
function viewCenter() { const r = vp.getBoundingClientRect(); return toWorld(r.left + r.width / 2 - 200, r.top + r.height / 2 - 250); }
function addCard(type, props = {}, at, cv = canvas(), { quiet } = {}) {
  const [w, h] = CARD_SIZE[type];
  let p = at || viewCenter();
  // Several new cards in a row fan out instead of hiding exactly behind each other.
  if (!at) while (cv.cards.some(k => Math.abs(k.x - p.x) < 10 && Math.abs(k.y - p.y) < 10)) p = { x: p.x + 36, y: p.y + 36 };
  const n = cv.cards.filter(k => k.type === type).length + 1;
  const base = { chat: { title: `Chat ${n}`, provider: S.settings.defaultProvider, model: S.settings.defaultModel, messages: [], system: '' },
                 note: { title: `Note ${n}`, text: '', editing: true },
                 html: { title: `Card ${n}`, code: '', editing: false },
                 web:  { title: `Web ${n}`, url: '' } }[type];
  const c = { ...base, ...props, id: uid(), type, x: Math.round(p.x), y: Math.round(p.y), w: props.w || w, h: props.h || h, z: Math.max(0, ...cv.cards.map(k => k.z || 0)) + 1 }; // new cards open in front
  if (type === 'chat') c.messages = (props.messages || []).filter(m => !m.pending);
  cv.cards.push(c);
  if (!quiet) selected = c.id;
  save(); render();
  if (type === 'chat' && !quiet) cardDom(c.id)?.querySelector('.composer textarea')?.focus();
  return c;
}
function deleteCard(id) {
  const cv = canvas(), c = cv.cards.find(k => k.id === id); if (!c) return;
  if (S.settings.confirmDelete && !confirm(`Delete "${c.title}"?`)) return;
  running.get(id)?.abort();
  S.trash.unshift({ card: c, canvas: cv.id, arrows: cv.arrows.filter(a => a.from === id || a.to === id), at: Date.now() });
  S.trash = S.trash.slice(0, 30);
  cv.cards = cv.cards.filter(k => k !== c);
  if (focusId === id) focusId = null;
  save(); render();
  toast(`Deleted "${c.title}". Press Ctrl+Z to bring it back.`);
}
function restoreLast() {
  const t = S.trash.shift(); if (!t) return toast('Nothing to restore.');
  const cv = S.canvases.find(c => c.id === t.canvas) || canvas();
  cv.cards.push(t.card); cv.arrows.push(...t.arrows); S.active = cv.id;
  save(); render(); toast(`Restored "${t.card.title}".`);
}
function select(id) {
  if (selected === id) return;
  selected = id;
  const c = findCard(id)[0];
  if (c?.unread) { c.unread = false; save(); renderAgents(); }
  $$('.card').forEach(el => el.classList.toggle('selected', el.dataset.id === id));
}
function toggleFocus(id) { focusId = focusId === id ? null : id; render(); }

const MIN_W = 220, MIN_H = 120;
const at = c => `translate(${c.x}px, ${c.y}px)`;
// One update per frame, however fast the pointer moves. While dragging, pages inside cards
// can't swallow the pointer (that made drags stick when passing over a web or live card).
function dragPointer(e, onMove, onEnd) {
  e.preventDefault();
  const z = canvas().view.z;
  let lx = e.clientX, ly = e.clientY, px = lx, py = ly, frame = 0;
  document.body.classList.add('dragging');
  const flush = () => { frame = 0; if (px !== lx || py !== ly) { onMove((px - lx) / z, (py - ly) / z); lx = px; ly = py; } };
  const move = ev => { px = ev.clientX; py = ev.clientY; if (!frame) frame = requestAnimationFrame(flush); };
  const up = () => {
    if (frame) { cancelAnimationFrame(frame); flush(); }
    document.body.classList.remove('dragging');
    window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up);
    onEnd?.(); drawArrows(); save();
  };
  window.addEventListener('pointermove', move); window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
}
let arrowFrame = 0;
const arrowsSoon = () => { if (!arrowFrame) arrowFrame = requestAnimationFrame(() => { arrowFrame = 0; drawArrows(); }); };
// The card you touch comes to the front.
function toFront(c, el) {
  const top = Math.max(0, ...canvas().cards.map(k => k.z || 0));
  if ((c.z || 0) === top && top) return;
  c.z = top + 1; el.style.zIndex = c.z; save();
}

// ---------- canvas interactions ----------
vp.addEventListener('pointerdown', e => {
  if (e.target.closest('.card, #zoom-ctl')) return;
  closeMenu(); select(null);
  if (e.button !== 0 && e.button !== 1) return;
  vp.classList.add('panning');
  stopViewAnim();
  document.activeElement?.blur?.();
  if (document.activeElement?.closest?.('.card')) document.activeElement.blur();
  const v = canvas().view;
  dragPointer(e, (dx, dy) => { v.x += dx * v.z; v.y += dy * v.z; applyView(); }, () => vp.classList.remove('panning'));
});
vp.addEventListener('wheel', e => {
  const inCard = e.target.closest('.card');
  if (inCard && !e.ctrlKey) return; // let card content scroll
  e.preventDefault();
  stopViewAnim();
  const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 400 : 1; // lines / pages → pixels (Firefox, some mice)
  const dx = e.deltaX * unit, dy = e.deltaY * unit;
  // Pinch (Ctrl+wheel) and the mouse wheel zoom; a sideways trackpad swipe or Shift+wheel pans.
  if (e.shiftKey && !e.ctrlKey) { canvas().view.x -= dy || dx; applyView(); save(); }
  else if (e.ctrlKey || Math.abs(dy) >= Math.abs(dx)) zoomAt(Math.exp(-Math.max(-120, Math.min(120, dy)) * (e.ctrlKey && Math.abs(dy) < 50 ? 0.01 : 0.0015)), e.clientX, e.clientY);
  else { canvas().view.x -= dx; applyView(); save(); }
}, { passive: false });
vp.addEventListener('contextmenu', e => {
  if (e.target.closest('.card')) return;
  e.preventDefault();
  const p = toWorld(e.clientX, e.clientY);
  openMenu(e.clientX, e.clientY, [
    ['💬 Chat here', () => addCard('chat', {}, p)],
    ['📝 Note here', () => addCard('note', {}, p)],
    ['🧩 Live card here', () => addCard('html', { editing: true }, p)],
    ['🌐 Web page here', async () => { const u = await ask('Web address', 'https://'); if (u) addCard('web', { url: u, title: u.replace(/^https?:\/\//, '').slice(0, 30) }, p); }],
    ['⤢ Fit everything', zoomFit],
  ]);
});

// ---------- menus, modal, toast ----------
function openMenu(x, y, items) {
  const m = $('#menu'); m.innerHTML = '';
  for (const [label, fn] of items) { const b = document.createElement('button'); b.textContent = label; b.onclick = () => { closeMenu(); fn(); }; m.append(b); }
  m.hidden = false;
  m.style.left = Math.min(x, innerWidth - 220) + 'px'; m.style.top = Math.min(y, innerHeight - m.offsetHeight - 8) + 'px';
}
function closeMenu() { $('#menu').hidden = true; }
document.addEventListener('pointerdown', e => { if (!e.target.closest('#menu')) closeMenu(); });
function openModal(html) { const m = $('#modal'), sh = m.querySelector('.sheet'); sh.className = 'sheet'; sh.onclick = sh.onchange = null; sh.innerHTML = html; m.hidden = false; return sh; }
function closeModal() { if (needsAcceptance() && !wiped) return openGate(); $('#modal').hidden = true; }
$('#modal').addEventListener('pointerdown', e => { if (e.target.id === 'modal') closeModal(); });
function ask(label, value = '') {
  return new Promise(done => {
    const sheet = openModal(`<form><h2>${esc(label)}</h2><input style="width:100%" value="${esc(value)}"><p><button class="primary">OK</button> <button type="button" class="cancel">Cancel</button></p></form>`);
    const f = sheet.querySelector('form'), inp = f.querySelector('input');
    const end = v => { closeModal(); done(v); };
    f.onsubmit = e => { e.preventDefault(); end(inp.value); };
    f.querySelector('.cancel').onclick = () => end(null);
    inp.focus(); inp.select();
  });
}
function toast(t, action) {
  const d = document.createElement('div'); d.textContent = t; $('#toast').append(d);
  if (action) { const b = document.createElement('button'); b.textContent = action[0]; b.onclick = () => { d.remove(); action[1](); }; d.append(' ', b); }
  setTimeout(() => d.remove(), action ? 8000 : 3800);
}
function download(name, text, type = 'application/json') {
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name.replace(/[\\/:*?"<>|]/g, '_'); a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

// ---------- settings ----------
let settingsTab = 'providers';
function openSettings(tab) {
  if (tab) settingsTab = tab;
  const st = S.settings;
  const tabs = [['providers', 'Providers'], ['appearance', 'Appearance'], ['skills', 'Skills'], ['plugins', 'Plugins'], ['voice', 'Voice'], ['flows', 'Flows & agents'], ['computer', 'Computer'], ['data', 'Data'], ['privacy', 'Privacy']];
  let body = '';
  if (settingsTab === 'providers') {
    body = `<p class="hint">Keys stay in this browser (localStorage) and go only to the provider you call. One OpenRouter key alone unlocks hundreds of models (GPT, Claude, Gemini, Grok, Llama, DeepSeek…).</p>
      ${Object.entries(PROVIDERS).map(([id, p]) => `<div class="row three" data-p="${id}"><label>${esc(p.label)}</label>
        <input type="password" class="key" placeholder="${p.noKey ? 'no key needed' : 'API key'}" value="${esc(S.providers[id]?.key || '')}" autocomplete="off">
        <input class="base" placeholder="${esc(p.base)}" value="${esc(S.providers[id]?.base || '')}" title="Address (leave empty for default)">
        <button class="test">Test</button></div>`).join('')}
      <h3>Your own providers</h3>
      <p class="hint">Any OpenAI-compatible server (vLLM, LiteLLM, Together, Fireworks, Azure via a proxy, a company gateway…), or another Anthropic/Gemini-style endpoint.</p>
      ${S.custom.map((p, i) => `<div class="row three" data-c="${i}"><input class="label" value="${esc(p.label)}"><input type="password" class="key" placeholder="API key" value="${esc(p.key || '')}" autocomplete="off"><input class="base" value="${esc(p.base)}" placeholder="https://host/v1"><span><select class="kind">${['openai', 'anthropic', 'google'].map(k => `<option ${k === p.kind ? 'selected' : ''}>${k}</option>`).join('')}</select><button class="rm" aria-label="Remove">🗑</button></span></div>`).join('')}
      <button class="add-custom">＋ Add provider</button>
      <h3>New chats start with</h3>
      <div class="row"><label>Provider</label><select class="defprov">${providerList().map(p => `<option value="${esc(p.id)}" ${p.id === st.defaultProvider ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select></div>
      <div class="row"><label>Model</label><input class="defmodel" value="${esc(st.defaultModel)}" placeholder="e.g. claude-sonnet-5-5"></div>
      <h3>New models</h3>
      <div class="row"><label>Switch to newer models automatically</label><span><input type="checkbox" class="consent-models" ${consent().models ? 'checked' : ''}> <button class="upg-now">Check now</button></span></div>
      <p class="hint">When a newer version of a model you use comes out (e.g. gpt-6.3-astra → gpt-6.4-astra), your chats, quick agents and default model move to it. Mosaic checks when it starts and every 6 hours, using your providers' model lists and OpenRouter's public list (this sends your IP address to them; see Settings → Privacy). Only the version changes: "mini", "preview" or dated models are never picked. To keep a chat on its model, tick <b>Keep this model</b> in its ⚙.</p>`;
  } else if (settingsTab === 'appearance') {
    body = `<h3>Theme</h3><div class="swatches">${Object.entries(THEMES).map(([k, t]) => `<button data-theme="${k}" class="${k === st.theme ? 'on' : ''}" style="background:${t.bg};color:${t.text};box-shadow: inset 0 -14px 0 ${t.accent}">${k}</button>`).join('')}</div>
      <div class="row"><label>Accent colour</label><span><input type="color" class="accent" value="${st.accent || THEMES[st.theme].accent}"> <button class="accent-reset">Theme default</button></span></div>
      <div class="row"><label>Font</label><select class="font">${Object.keys(FONTS).map(f => `<option ${f === st.font ? 'selected' : ''}>${f}</option>`).join('')}</select></div>
      <div class="row"><label>Text size: <b class="v-fontSize">${st.fontSize}px</b></label><input type="range" min="11" max="20" class="num" data-k="fontSize" value="${st.fontSize}"></div>
      <div class="row"><label>Corner roundness: <b class="v-radius">${st.radius}px</b></label><input type="range" min="0" max="28" class="num" data-k="radius" value="${st.radius}"></div>
      <div class="row"><label>Card opacity: <b class="v-cardOpacity">${st.cardOpacity}</b></label><input type="range" min="0.3" max="1" step="0.05" class="num" data-k="cardOpacity" value="${st.cardOpacity}"></div>
      <div class="row"><label>Card glass blur: <b class="v-blur">${st.blur}px</b></label><input type="range" min="0" max="30" class="num" data-k="blur" value="${st.blur}"></div>
      <h3>Wallpaper</h3>
      <div class="row"><label>Image/video link or CSS</label><input class="wallpaper" value="${esc(st.wallpaper)}" placeholder="https://…jpg, https://…mp4, or linear-gradient(…)"></div>
      <div class="row"><label>Or a file</label><input type="file" class="wpfile" accept="image/*"></div>
      <p class="hint">Tip: lower the card opacity and add blur for a frosted-glass look over your wallpaper.</p>
      <h3>Layout</h3>
      <div class="row"><label>Dot grid</label><input type="checkbox" class="chk" data-k="grid" ${st.grid ? 'checked' : ''}></div>
      <div class="row"><label>Compact headers</label><input type="checkbox" class="chk" data-k="compact" ${st.compact ? 'checked' : ''}></div>
      <h3>Typing sound</h3>
      <div class="row"><label>Sound while you type</label><select class="tsound"><option value="off">Off</option>${Object.entries(SOUNDS).map(([k, l]) => `<option value="${k}" ${k === st.typingSound ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="row"><label>Volume: <b class="v-typingVolume">${st.typingVolume}</b></label><input type="range" min="0.05" max="1" step="0.05" class="tts-num" data-k="typingVolume" value="${st.typingVolume}"></div>
      <p class="hint">Type in any box to hear it. Space, Enter and Backspace sound a little deeper, like bigger keys.</p>
      <h3>Typing sound</h3>
      <div class="row"><label>Sound while typing</label><select class="tsound"><option value="off">Off</option>${Object.entries(SOUNDS).map(([k, l]) => `<option value="${k}" ${k === st.typingSound ? 'selected' : ''}>${l}</option>`).join('')}</select></div>
      <div class="row"><label>Volume: <b class="v-typingVolume">${st.typingVolume}</b></label><input type="range" min="0.05" max="1" step="0.05" class="tts-num" data-k="typingVolume" value="${st.typingVolume}"></div>
      <div class="row"><label>Try it</label><input placeholder="Type here to hear it" aria-label="Try the typing sound"></div>
      <div class="row"><label>Canvas only (hide sidebar)</label><input type="checkbox" class="chk" data-k="canvasOnly" ${st.canvasOnly ? 'checked' : ''}> <span class="hint">Ctrl+\\ toggles</span></div>
      <h3>Custom CSS</h3><p class="hint">Anything else: restyle any part of the app. Example: <code>.card header { background: var(--accent); }</code></p>
      <textarea class="css" rows="6" style="width:100%;font-family:monospace">${esc(st.customCss)}</textarea>`;
  } else if (settingsTab === 'skills') {
    const fromPlugins = allSkills().filter(k => k.plugin);
    body = `<p class="hint">Skills work like Claude's: a name, a short description and instructions. Use one yourself by starting a message with <code>/name</code>. Tick <b>AI can load it</b> and every chat sees its description and loads the instructions by itself when they fit the request. You can import <code>SKILL.md</code> files made for Claude Code. (To give the AI a card's contents, mention it with <code>@Card title</code>.)</p>
      <p><button class="imp-skill">⬆ Import SKILL.md files…</button><input type="file" class="skillfile" accept=".md,text/markdown,text/plain" multiple hidden> <button class="add-skill">＋ New skill</button></p>
      ${S.skills.map((k, i) => `<div data-s="${i}" style="border-top:1px solid var(--border);padding-top:6px">
        <div class="row"><label>Name</label><input class="sname" value="${esc(k.name)}"></div>
        <div class="row"><label>Description</label><input class="sdesc" value="${esc(k.description || '')}" placeholder="What is it for? The AI reads this to decide."></div>
        <div class="row"><label>Instructions</label><textarea class="stext" rows="4">${esc(k.text)}</textarea></div>
        <div class="row"><label><input type="checkbox" class="sauto" ${k.auto ? 'checked' : ''}> AI can load it</label><span><button class="sexp">⬇ SKILL.md</button> <button class="rm">🗑 Remove</button></span></div></div>`).join('')}
      ${fromPlugins.length ? `<h3>From plugins</h3>${fromPlugins.map(k => `<p><code>/${esc(k.name)}</code> ${esc(k.description)} <span class="hint">(${esc(k.plugin)}${k.auto ? ', AI can load it' : ''})</span></p>`).join('')}` : ''}`;
  } else if (settingsTab === 'plugins') {
    const count = p => [p.agents.length && `${p.agents.length} agents`, p.skills.length && `${p.skills.length} skills`, p.cards.length && `${p.cards.length} cards`, p.css && 'a look'].filter(Boolean).join(' · ');
    const avail = CATALOG.filter(c => !S.plugins.some(p => p.id === c.id));
    body = `<p class="hint">Plugins add skills, ready-made agents, live cards and looks. Use their agents and cards with <b>🧰 From plugins</b> in the sidebar. Plugins are data only: they can't run code in Mosaic or read your keys (their cards run in a sandbox).</p>
      <h3>Installed</h3>${S.plugins.length ? S.plugins.map((p, i) => `<div class="row" data-pl="${i}"><label><input type="checkbox" class="pon" ${p.enabled ? 'checked' : ''}> <b>${esc(p.name)}</b> <span class="hint">v${esc(p.version)}</span></label><span><span class="hint">${esc(p.description)} · ${count(p)}</span><br><button class="pexp">⬇ Export</button> <button class="prm">🗑 Remove</button></span></div>`).join('') : '<p class="hint">None yet.</p>'}
      ${avail.length ? `<h3>Get plugins</h3>${avail.map(p => `<div class="row"><label><b>${esc(p.name)}</b></label><span><span class="hint">${esc(p.description)}</span><br><button class="pget" data-id="${p.id}">＋ Install</button></span></div>`).join('')}` : ''}
      <h3>Install from elsewhere</h3>
      <p><button class="pfile-btn">⬆ From a file (.json)…</button><input type="file" class="pfile" accept=".json,application/json" hidden> <button class="purl">🔗 From a link…</button></p>
      <h3>Make your own</h3><p class="hint">Bundle your skills into a plugin file to share with friends, or write one by hand (format in the README).</p>
      <p><button class="pmine">⬇ Export my skills as a plugin</button></p>`;
  } else if (settingsTab === 'voice') {
    const sttProviders = providerList().filter(p => (p.kind === 'openai' || p.kind === 'google') && p.id !== 'local');
    body = `<p class="hint">Click 🎙 in a chat (or press Ctrl+M), speak, then click again. One AI turns your voice into text, and if you like, a second AI cleans it up (removes "um", fixes punctuation, uses your spellings), like Wispr Flow. The text goes into the message box so you can check it before sending.</p>
      <div class="row"><label>Transcribe with</label><select class="vprov">${sttProviders.map(p => `<option value="${esc(p.id)}" ${p.id === st.voiceProvider ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select></div>
      <div class="row"><label>Speech model</label><input class="vmodel" value="${esc(st.voiceModel)}" placeholder="default: whisper-1 (OpenAI), whisper-large-v3-turbo (Groq); Gemini: type a model"></div>
      <div class="row"><label>Language</label><input class="vlang" value="${esc(st.voiceLanguage)}" placeholder="automatic, or e.g. en, de, fr"></div>
      <div class="row"><label>Clean up the text</label><input type="checkbox" class="chk" data-k="voiceCleanup" ${st.voiceCleanup ? 'checked' : ''}></div>
      <div class="row"><label>Clean up with</label><select class="cprov"><option value="">The chat's own AI</option>${providerList().map(p => `<option value="${esc(p.id)}" ${p.id === st.cleanupProvider ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select></div>
      <div class="row"><label>Clean-up model</label><input class="cmodel" value="${esc(st.cleanupModel)}" placeholder="needed only when you pick an AI above"></div>
      <div class="row"><label>Send right away</label><input type="checkbox" class="chk" data-k="voiceAutoSend" ${st.voiceAutoSend ? 'checked' : ''}></div>
      <div class="row"><label>Read answers aloud</label><input type="checkbox" class="chk" data-k="readAloud" ${st.readAloud ? 'checked' : ''}> <span class="hint">or press 🔊 under any answer</span></div>
      <h3>Reading voice</h3>
      <div class="row"><label>Voice comes from</label><select class="tts-engine"><option value="system">This computer's voices</option><option value="piper" ${st.ttsEngine === 'piper' ? 'selected' : ''}>Downloaded voices (Piper: free, offline)</option><option value="eleven" ${st.ttsEngine === 'eleven' ? 'selected' : ''}>ElevenLabs (your API key)</option></select></div>
      ${st.ttsEngine === 'eleven' ? `<div class="row"><label>ElevenLabs API key</label><input type="password" class="el-key" autocomplete="off" value="${esc(S.providers.elevenlabs?.key || '')}" placeholder="from elevenlabs.io → Developers → API keys"></div>
        <div class="row"><label>Voice</label><span class="row pv" style="margin:0"><select class="el-voice"><option value="${esc(st.elevenVoice)}">${st.elevenVoice ? 'Loading…' : 'Add your key, then press ⟳'}</option></select><button class="el-load" title="Load my voices">⟳</button></span></div>
        <div class="row"><label>Model</label><input class="el-model" list="el-models" value="${esc(st.elevenModel)}"><datalist id="el-models"><option value="eleven_multilingual_v2"><option value="eleven_v3"><option value="eleven_flash_v2_5"><option value="eleven_turbo_v2_5"></datalist></div>
        <p class="hint">The list shows the voices in your ElevenLabs account. To get more, open the <a href="https://elevenlabs.io/app/voice-library" target="_blank" rel="noopener">Voice Library</a>, press <b>Add to my voices</b> on the ones you like, then press ⟳ here. ElevenLabs charges per character read (see your plan). Speed works from 0.7 to 1.2.</p>`
      : st.ttsEngine === 'piper' ? `<div class="piper-list"><p class="hint">Loading your voices…</p></div>
        <p><button class="pv-import-btn">⬆ Import voice files…</button><input type="file" class="pv-import" multiple accept=".onnx,.json" hidden> <button class="pv-install">Install Piper</button></p>
        <p class="hint">Get a voice: listen to them at <a href="https://rhasspy.github.io/piper-samples/" target="_blank" rel="noopener">rhasspy.github.io/piper-samples</a>, then download both files of the one you like (<code>name.onnx</code> and <code>name.onnx.json</code>) from <a href="https://huggingface.co/rhasspy/piper-voices/tree/main" target="_blank" rel="noopener">huggingface.co/rhasspy/piper-voices</a> and import them both here. There are 100+ voices in 40+ languages, including German. They play offline and cost nothing. Needs the desktop app and Piper (the button installs it with Python's pip).</p>`
      : `<div class="row"><label>Voice</label><select class="tts-voice"><option value="">Default${st.voiceLanguage ? ' for ' + esc(st.voiceLanguage) : ''}</option>${(window.speechSynthesis?.getVoices() || []).map(v => `<option value="${esc(v.name)}" ${v.name === st.ttsVoice ? 'selected' : ''}>${esc(v.name)} (${esc(v.lang)})</option>`).join('')}</select></div>
        <div class="row"><label>Pitch: <b class="v-ttsPitch">${st.ttsPitch}</b></label><input type="range" min="0" max="2" step="0.05" class="tts-num" data-k="ttsPitch" value="${st.ttsPitch}"></div>
        <p class="hint">More voices: Windows Settings → Time &amp; language → Speech → <b>Add voices</b>. Mac: System Settings → Accessibility → Spoken Content → System voice → <b>Manage voices</b>. Restart Mosaic after adding one.</p>`}
      <div class="row"><label>Speed: <b class="v-ttsRate">${st.ttsRate}</b></label><input type="range" min="0.5" max="2" step="0.05" class="tts-num" data-k="ttsRate" value="${st.ttsRate}"></div>
      <div class="row"><label>Volume: <b class="v-ttsVolume">${st.ttsVolume}</b></label><input type="range" min="0" max="1" step="0.05" class="tts-num" data-k="ttsVolume" value="${st.ttsVolume}"></div>
      <p><button class="tts-try">▶ Try it</button></p>
      <h3>Dictionary</h3><p class="hint">One per line: what it hears => what you want. Example: <code>mosaik => Mosaic</code></p>
      <textarea class="dict" rows="5" style="width:100%">${esc(st.dictionary)}</textarea>
      <p class="hint">Free and private: run a local Whisper server (e.g. faster-whisper-server or LocalAI), add it under Providers → Your own providers, and pick it here.</p>`;
  } else if (settingsTab === 'flows') {
    body = `<h3>Agents talk to each other</h3>
      <div class="row"><label>Agents on the same canvas can message each other</label><input type="checkbox" class="chk" data-k="agentsTalk" ${st.agentsTalk ? 'checked' : ''}></div>
      <div class="row"><label>Notify me when an agent finishes</label><input type="checkbox" class="chk notify" data-k="notify" ${st.notify ? 'checked' : ''}> <span class="hint">while Mosaic is in the background</span></div>
      <p class="hint">Each chat is told the names of the other chats on its canvas. They talk in text, right in their chats: <code>@@Reviewer: what do you think?</code> sends a message, and <code>@@task Coder: build the login page</code> hands over a task, whose result comes back to the sender by itself. It goes on until the limit below. Tip: give your chats clear names and roles (⚙ → System prompt), then ask one of them to start.</p>
      <h3>Quick agents</h3><p class="hint">Buttons in the sidebar: each click opens a new chat with that AI, so you can run several copies side by side.</p>
      ${st.quickAgents.map((q, i) => `<div class="row quick" data-q="${i}"><input class="q-label" value="${esc(q.label)}" placeholder="Name" aria-label="Name">
        <select class="q-prov" aria-label="Provider">${providerList().map(p => `<option value="${esc(p.id)}" ${p.id === q.provider ? 'selected' : ''}>${esc(p.label)}</option>`).join('')}</select>
        <input class="q-model" list="qm-${i}" value="${esc(q.model)}" placeholder="model" aria-label="Model"><datalist id="qm-${i}">${(MODEL_HINTS[q.provider] || []).map(m => `<option value="${esc(m)}">`).join('')}</datalist>
        <button class="q-del" title="Remove" aria-label="Remove">✕</button></div>`).join('')}
      <p><button class="q-add">＋ Add quick agent</button></p>
      <h3>Flows</h3><p class="hint"><p class="hint">Drag the dot on a card's right edge onto another card. When a chat finishes, its answer goes on: into the next chat as a message, into a note as a new section, into a live card if it contains an html block, or into a web card if it contains a link. Click an arrow to add an instruction or remove it.</p>
      <div class="row"><label>Max hand-offs / agent messages in a row</label><input type="number" min="1" max="1000" class="num" data-k="flowMaxHops" value="${st.flowMaxHops}"></div>
      <div class="row"><label>Enter sends (Shift+Enter = new line)</label><input type="checkbox" class="chk" data-k="sendOnEnter" ${st.sendOnEnter ? 'checked' : ''}></div>
      <div class="row"><label>Ask before deleting cards</label><input type="checkbox" class="chk" data-k="confirmDelete" ${st.confirmDelete ? 'checked' : ''}></div>`;
  } else if (settingsTab === 'computer') {
    body = `<h3>Let AI control this computer</h3>
      <p class="hint">Desktop app only. A chat with <b>🖥 Can control this computer</b> ticked (⚙ in its title bar) can look at your screen, move the mouse, click and type, like a person sitting at your computer. Works with Claude (an Anthropic key, or My subscriptions → <code>claude</code>) and GPT (an OpenAI key). While it works, Mosaic minimizes itself and a bar at the top of the screen shows each step, with <b>Stop</b> (or Ctrl+Shift+X, ⌘⇧X on a Mac).</p>
      <p class="hint" style="color:#f5a524">The AI acts as you: it can open, change or delete files, send messages and buy things, and text on websites can trick it. Close anything private first, stay at the computer, and keep "Ask me" on for email, banking and shopping.</p>
      <div class="row"><label>Allow computer control</label><input type="checkbox" class="chk" data-k="computerUse" ${st.computerUse ? 'checked' : ''}></div>
      <div class="row"><label>Before each click or key</label><select class="cumode"><option value="ask" ${st.computerMode !== 'auto' ? 'selected' : ''}>Ask me (Allow · Allow all · Stop)</option><option value="auto" ${st.computerMode === 'auto' ? 'selected' : ''}>Don't ask</option></select></div>
      <div class="row"><label>Max steps per message</label><input type="number" min="1" max="500" class="num" data-k="computerMaxSteps" value="${st.computerMaxSteps}"></div>
      <p class="hint">Mac: allow Mosaic in System Settings → Privacy &amp; Security → <b>Screen Recording</b> and <b>Accessibility</b>. Linux: needs an X11 session (not Wayland). Only the main screen is used.</p>`;
  } else if (settingsTab === 'privacy') {
    const acc = S.legal?.accepted, ch = consent(), when = iso => iso ? new Date(iso).toLocaleString() : '';
    body = `<p class="hint">Mosaic has no account and no server: everything below is stored only on this device. No cookies, no tracking, no analytics.</p>
      <h3>Documents</h3>
      <p>${Object.entries(DOCS).map(([k, l]) => `<button data-doc-open="${k}">${l}</button>`).join(' ')}</p>
      <p class="hint">${acc ? `You accepted the Terms of Service and Privacy Policy version <b>${esc(acc.version)}</b> on ${esc(when(acc.at))}.` : 'You have not accepted the terms yet.'}</p>
      <h3>Optional connections</h3>
      <div class="row"><label>Check for newer AI models</label><span><input type="checkbox" class="consent-models" ${ch.models ? 'checked' : ''}> <span class="hint">sends your IP address to OpenRouter and your AI providers every 6 hours; no chat content</span></span></div>
      ${isDesktop() ? `<div class="row"><label>Check for app updates</label><span><input type="checkbox" class="consent-updates" ${ch.updates ? 'checked' : ''}> <span class="hint">sends your IP address and app version to GitHub every 4 hours</span></span></div>` : ''}
      <p class="hint">${ch.at ? `Last changed ${esc(when(ch.at))}.` : ''} Everything else only connects when you use it (a chat, a weather widget, a web card). The full list: <b>Third-party services</b> above.</p>
      <h3>AI training</h3>
      <p class="hint">Mosaic never uses your data to train AI and never sends it anywhere for that. The AI services you connect decide this under their own terms, and for some it depends on your account settings there. Check these before you send personal data:</p>
      <ul class="hint"><li>ChatGPT / Codex subscription: <a href="https://chatgpt.com/#settings/DataControls" target="_blank" rel="noopener">ChatGPT → Settings → Data controls</a></li>
      <li>Claude / Claude Code subscription: <a href="https://claude.ai/settings/data-privacy-controls" target="_blank" rel="noopener">Claude → Settings → Privacy</a></li>
      <li>Gemini: <a href="https://myactivity.google.com/product/gemini" target="_blank" rel="noopener">Gemini Apps Activity</a></li>
      <li>API keys (OpenAI, Anthropic, Google, OpenRouter, ElevenLabs, …): see each company's API data policy.</li></ul>
      <h3>Your data</h3>
      <p><button class="p-export">⬇ Export all my data</button> <span class="hint">one file with everything Mosaic stored, including API keys${isDesktop() ? '. Imported voices stay in ~/.mosaic/voices.' : '.'}</span></p>
      <p><button class="p-delete danger">Delete all my data</button> <span class="hint">removes everything from this device, for good${isDesktop() ? ', including imported voices and what websites in web cards stored' : '. Websites you opened in web cards may keep their own cookies: clear them in your browser\'s site settings.'}</span></p>
      <p class="hint">Data you already sent to an AI service is kept under that service's rules; ask the service to delete it.</p>`;
  } else if (settingsTab === 'data') {
    body = `<h3>Updates</h3><p class="up-status hint">Updates come with the Mosaic desktop app. The web version always loads the newest files.</p><p><button class="up-check">Check for updates</button></p>
      <h3>Your data</h3><p class="hint">Everything lives in this browser. Back it up or move it to another computer as one file.</p>
      <p><button class="exp">⬇ Export workspace (without keys)</button> <button class="exp-keys">⬇ Export with keys</button></p>
      <p><label><button class="imp-btn">⬆ Import workspace…</button><input type="file" class="imp" accept=".json,application/json" hidden></label></p>
      <p><button class="reset danger">Delete all my data…</button> <span class="hint">(also in Settings → Privacy)</span></p>`;
  }
  const sheet = openModal(`<h2>Settings</h2><div class="tabs">${tabs.map(([k, l]) => `<button data-tab="${k}" class="${k === settingsTab ? 'on' : ''}">${l}</button>`).join('')}<span class="spacer"></span><button class="close">✕ Close</button></div>${body}`);
  sheet.querySelector('.close').onclick = closeModal;
  $$('[data-tab]', sheet).forEach(b => b.onclick = () => openSettings(b.dataset.tab));
  const persist = () => { save(); applyAppearance(); };

  $$('[data-p]', sheet).forEach(row => {
    const id = row.dataset.p, o = () => (S.providers[id] ||= {});
    row.querySelector('.key').oninput = e => { o().key = e.target.value.trim(); save(); };
    row.querySelector('.base').oninput = e => { o().base = e.target.value.trim(); save(); };
    row.querySelector('.test').onclick = () => testProvider(providerCfg(id));
  });
  $$('[data-c]', sheet).forEach(row => {
    const p = S.custom[row.dataset.c];
    row.querySelector('.label').oninput = e => { p.label = e.target.value; save(); };
    row.querySelector('.key').oninput = e => { p.key = e.target.value.trim(); save(); };
    row.querySelector('.base').oninput = e => { p.base = e.target.value.trim().replace(/\/+$/, ''); save(); };
    row.querySelector('.kind').onchange = e => { p.kind = e.target.value; save(); };
    row.querySelector('.rm').onclick = () => { S.custom = S.custom.filter(x => x !== p); save(); openSettings(); };
  });
  const on = (sel, ev, fn) => { const el = sheet.querySelector(sel); if (el) el[ev] = fn; };
  on('.add-custom', 'onclick', () => { S.custom.push({ id: 'custom-' + uid(), label: 'My provider', kind: 'openai', base: '', key: '' }); save(); openSettings(); });
  on('.defprov', 'onchange', e => { st.defaultProvider = e.target.value; save(); });
  on('.defmodel', 'oninput', e => { st.defaultModel = e.target.value.trim(); save(); });
  $$('[data-theme]', sheet).forEach(b => b.onclick = () => { st.theme = b.dataset.theme; st.accent = ''; persist(); openSettings(); });
  on('.accent', 'oninput', e => { st.accent = e.target.value; persist(); });
  on('.accent-reset', 'onclick', () => { st.accent = ''; persist(); openSettings(); });
  on('.font', 'onchange', e => { st.font = e.target.value; persist(); });
  on('.cumode', 'onchange', e => { st.computerMode = e.target.value; save(); });
  on('.upg-now', 'onclick', () => upgradeModels(true));
  on('.consent-models', 'onchange', e => setChoices(e.target.checked, consent().updates));
  on('.consent-updates', 'onchange', e => setChoices(consent().models, e.target.checked));
  on('.p-export', 'onclick', exportAll);
  on('.p-delete', 'onclick', deleteAll);
  $$('[data-doc-open]', sheet).forEach(b => b.onclick = () => openDoc(b.dataset.docOpen));
  on('.tsound', 'onchange', e => { st.typingSound = e.target.value; save(); if (e.target.value !== 'off') playKey(e.target.value, st.typingVolume); });
  on('.tts-engine', 'onchange', e => { st.ttsEngine = e.target.value; save(); openSettings('voice'); });
  on('.tts-voice', 'onchange', e => { st.ttsVoice = e.target.value; save(); });
  $$('.tts-num', sheet).forEach(i => i.oninput = () => { st[i.dataset.k] = Number(i.value); sheet.querySelector('.v-' + i.dataset.k).textContent = i.value; save(); });
  on('.tts-try', 'onclick', () => speak('Hello! This is how I will read your answers in Mosaic.'));
  if (settingsTab === 'voice' && st.ttsEngine !== 'piper' && window.speechSynthesis && !speechSynthesis.getVoices().length) speechSynthesis.onvoiceschanged = () => { speechSynthesis.onvoiceschanged = null; if (settingsTab === 'voice' && !$('#modal').hidden) openSettings('voice'); };
  if (sheet.querySelector('.piper-list')) fillPiperList(sheet);
  const loadEleven = async () => {
    const sel = sheet.querySelector('.el-voice'); if (!sel) return;
    try {
      const { voices } = await (await eleven('/voices')).json();
      if (!sheet.contains(sel)) return;
      sel.innerHTML = `<option value="">Pick a voice</option>` + voices.map(v => `<option value="${esc(v.voice_id)}" ${v.voice_id === st.elevenVoice ? 'selected' : ''}>${esc(v.name)}${v.labels?.accent ? ' · ' + esc(v.labels.accent) : ''}${v.category ? ' (' + esc(v.category) + ')' : ''}</option>`).join('');
    } catch (e) { toast(e.message); }
  };
  if (sheet.querySelector('.el-voice') && S.providers.elevenlabs?.key) loadEleven();
  on('.el-load', 'onclick', loadEleven);
  on('.el-key', 'onchange', e => { S.providers.elevenlabs = { key: e.target.value.trim() }; save(); loadEleven(); });
  on('.el-voice', 'onchange', e => { st.elevenVoice = e.target.value; save(); });
  on('.el-model', 'oninput', e => { st.elevenModel = e.target.value.trim(); save(); });
  on('.pv-install', 'onclick', async e => {
    e.target.disabled = true; e.target.textContent = 'Installing Piper…';
    try { await bridgeFetch('/voices/install'); toast('Piper is installed.'); } catch (err) { toast(err.message); }
    e.target.disabled = false; e.target.textContent = 'Install Piper';
  });
  on('.pv-import-btn', 'onclick', () => sheet.querySelector('.pv-import').click());
  on('.pv-import', 'onchange', async e => {
    const files = [...e.target.files];
    if (!files.length) return;
    toast(`Importing ${files.length} file${files.length > 1 ? 's' : ''}…`);
    try {
      let last;
      for (const f of files) last = await (await bridgeFetch(`/voices/import?file=${encodeURIComponent(f.name)}`, f)).json();
      if (last.ready) { st.piperVoice = last.name; save(); toast(`Voice "${last.name}" is ready.`); }
      else toast(`Got it. Now import the voice's other file too (${last.name}.onnx and ${last.name}.onnx.json).`);
    } catch (err) { toast(err.message); }
    if (settingsTab === 'voice' && !$('#modal').hidden) openSettings('voice');
  });
  $$('[data-q]', sheet).forEach(row => {
    const q = st.quickAgents[row.dataset.q], done = () => { save(); renderQuickAgents(); };
    row.querySelector('.q-label').oninput = e => { q.label = e.target.value.trim() || 'Agent'; done(); };
    row.querySelector('.q-prov').onchange = e => { q.provider = e.target.value; q.model = MODEL_HINTS[q.provider]?.[0] || ''; done(); openSettings('flows'); };
    row.querySelector('.q-model').oninput = e => { q.model = e.target.value.trim(); done(); };
    row.querySelector('.q-del').onclick = () => { st.quickAgents.splice(row.dataset.q, 1); done(); openSettings('flows'); };
  });
  on('.q-add', 'onclick', () => { st.quickAgents.push({ label: 'New agent', provider: st.defaultProvider, model: MODEL_HINTS[st.defaultProvider]?.[0] || '' }); save(); renderQuickAgents(); openSettings('flows'); });
  $$('.num', sheet).forEach(i => i.oninput = () => { st[i.dataset.k] = Number(i.value); const v = sheet.querySelector('.v-' + i.dataset.k); if (v) v.textContent = i.value + (/opacity/i.test(i.dataset.k) ? '' : 'px'); persist(); });
  $$('.chk', sheet).forEach(i => i.onchange = () => { st[i.dataset.k] = i.checked; persist(); });
  on('.wallpaper', 'onchange', e => { st.wallpaper = e.target.value.trim(); persist(); });
  on('.wpfile', 'onchange', e => {
    const f = e.target.files[0]; if (!f) return;
    if (f.size > 3e6) return toast('That picture is over 3 MB, too big to keep in the browser. Use a link instead.');
    const r = new FileReader(); r.onload = () => { st.wallpaper = r.result; persist(); openSettings(); }; r.readAsDataURL(f);
  });
  on('.vprov', 'onchange', e => { st.voiceProvider = e.target.value; save(); });
  on('.vmodel', 'oninput', e => { st.voiceModel = e.target.value.trim(); save(); });
  on('.vlang', 'oninput', e => { st.voiceLanguage = e.target.value.trim(); save(); });
  on('.cprov', 'onchange', e => { st.cleanupProvider = e.target.value; save(); });
  on('.cmodel', 'oninput', e => { st.cleanupModel = e.target.value.trim(); save(); });
  on('.dict', 'oninput', e => { st.dictionary = e.target.value; save(); });
  on('.css', 'oninput', e => { st.customCss = e.target.value; persist(); });
  $$('[data-s]', sheet).forEach(row => {
    const s = S.skills[row.dataset.s];
    row.querySelector('.sname').onchange = e => { s.name = slug(e.target.value) || s.name; e.target.value = s.name; save(); };
    row.querySelector('.sdesc').oninput = e => { s.description = e.target.value; save(); };
    row.querySelector('.stext').oninput = e => { s.text = e.target.value; save(); };
    row.querySelector('.sauto').onchange = e => { s.auto = e.target.checked; save(); };
    row.querySelector('.sexp').onclick = () => download(`${s.name}-SKILL.md`, toSkillMd(s), 'text/markdown');
    row.querySelector('.rm').onclick = () => { S.skills = S.skills.filter(x => x !== s); save(); openSettings(); };
  });
  on('.add-skill', 'onclick', () => { S.skills.unshift({ name: 'skill-' + (S.skills.length + 1), description: '', text: '', auto: false }); save(); openSettings(); });
  on('.imp-skill', 'onclick', () => sheet.querySelector('.skillfile').click());
  on('.skillfile', 'onchange', async e => {
    let n = 0;
    for (const f of e.target.files) {
      const k = parseSkillMd(await f.text(), f.name.replace(/(-?SKILL)?\.md$/i, '') || 'skill');
      if (!k.text) continue;
      const old = S.skills.findIndex(x => x.name === k.name);
      if (old >= 0) S.skills[old] = { ...S.skills[old], ...k }; else S.skills.unshift({ ...k, auto: true });
      n++;
    }
    save(); openSettings(); toast(`${n} skill${n === 1 ? '' : 's'} imported.`);
  });
  $$('[data-pl]', sheet).forEach(row => {
    const p = S.plugins[row.dataset.pl];
    row.querySelector('.pon').onchange = e => { p.enabled = e.target.checked; save(); applyAppearance(); };
    row.querySelector('.pexp').onclick = () => { const { enabled, ...plain } = p; download(`${p.id}.mosaic-plugin.json`, JSON.stringify(plain, null, 2)); };
    row.querySelector('.prm').onclick = () => { if (confirm(`Remove the plugin "${p.name}"?`)) { S.plugins = S.plugins.filter(x => x !== p); save(); applyAppearance(); openSettings(); } };
  });
  $$('.pget', sheet).forEach(b => b.onclick = () => { installPlugin(CATALOG.find(c => c.id === b.dataset.id)); openSettings(); });
  on('.pfile-btn', 'onclick', () => sheet.querySelector('.pfile').click());
  on('.pfile', 'onchange', e => {
    const f = e.target.files[0]; if (!f) return;
    f.text().then(t => { installPlugin(JSON.parse(t)); openSettings(); }).catch(err => toast('Not a valid plugin: ' + err.message));
  });
  on('.purl', 'onclick', async () => {
    const u = await ask('Link to a plugin .json file (https://…)', 'https://');
    if (!u || !/^https:\/\//i.test(u)) return u && toast('The link must start with https://');
    try { const r = await fetch(u); if (!r.ok) throw new Error(r.status + ' ' + r.statusText); installPlugin(await r.json()); }
    catch (err) { toast('Could not install: ' + err.message); }
    openSettings('plugins');
  });
  on('.notify', 'onchange', async e => {
    st.notify = e.target.checked; save();
    if (st.notify && window.Notification && Notification.permission !== 'granted' && await Notification.requestPermission() !== 'granted') toast('Notifications are blocked: allow them for Mosaic in your system settings.');
  });
  on('.pmine', 'onclick', () => download('my-skills.mosaic-plugin.json', JSON.stringify({ name: 'My skills', version: '1.0.0', description: 'Skills shared from Mosaic', skills: S.skills }, null, 2)));
  const exportWs = withKeys => {
    const data = structuredClone(S);
    if (!withKeys) { for (const p of Object.values(data.providers)) delete p.key; for (const p of data.custom) delete p.key; }
    download(`mosaic-workspace-${new Date().toISOString().slice(0, 10)}.json`, JSON.stringify(data, null, 2));
  };
  on('.up-check', 'onclick', async () => { await updateApi('check'); setTimeout(() => pollUpdate(true), 2500); });
  if (sheet.querySelector('.up-status')) pollUpdate();
  on('.exp', 'onclick', () => exportWs(false));
  on('.exp-keys', 'onclick', () => { if (confirm('This file will contain your API keys in plain text. Keep it private. Continue?')) exportWs(true); });
  on('.imp-btn', 'onclick', () => sheet.querySelector('.imp').click());
  on('.imp', 'onchange', e => {
    const f = e.target.files[0]; if (!f) return;
    f.text().then(t => {
      const d = JSON.parse(t);
      if (d?.v !== 1 || !Array.isArray(d.canvases) || !d.canvases.length) throw new Error('Not a Mosaic workspace file.');
      if (!confirm('Replace your current workspace with this file? (Your current keys are kept if the file has none.)')) return;
      const keys = { providers: S.providers, custom: S.custom };
      S = { ...defaults(), ...d, settings: { ...defaults().settings, ...d.settings } };
      for (const [id, p] of Object.entries(keys.providers)) if (p.key && !S.providers[id]?.key) (S.providers[id] ||= {}).key = p.key;
      save(); applyAppearance(); render(); closeModal(); toast('Workspace imported.');
    }).catch(err => toast('Import failed: ' + err.message));
  });
  on('.reset', 'onclick', deleteAll);
}
async function testProvider(cfg) {
  if (!cfg.key && !cfg.noKey) return toast(`Add a key for ${cfg.label} first.`);
  try { const ms = await listModels(cfg); toast(`✓ ${cfg.label} works: ${ms.length} models available.`); }
  catch (e) { toast(`✗ ${cfg.label}: ${e.message.slice(0, 200)}`); }
}

// ---------- right panel: what the agents are coding, and Blender ----------
const blenderLog = []; // newest first; only in memory, the pictures are big
let blender = { status: 'unknown', text: 'Not checked yet', image: '' };
let panelRaf = 0;
function showPanel(tab) { S.settings.panel = true; S.settings.panelTab = tab; save(); renderPanel(); if (tab === 'blender' && blender.status === 'unknown') blenderCheck(); }
function renderPanel() {
  if (panelRaf) return;
  panelRaf = requestAnimationFrame(() => { panelRaf = 0; drawPanel(); });
}
function drawPanel() {
  const p = $('#panel'), st = S.settings;
  p.hidden = !st.panel;
  if (!st.panel) return;
  $$('[data-ptab]', p).forEach(b => b.setAttribute('aria-selected', b.dataset.ptab === st.panelTab));
  const body = p.querySelector('.pbody'), top = body.scrollTop;
  if (body.contains(document.activeElement) && document.activeElement.matches('textarea, input, select')) return; // don't wipe what you are typing
  if (st.panelTab === 'blender') body.innerHTML = blenderHtml(); else body.innerHTML = codeHtml();
  body.scrollTop = top;
}
let panelItems = [];
function codeHtml() {
  const chats = canvas().cards.filter(k => k.type === 'chat');
  const agent = S.settings.panelAgent;
  panelItems = chats.filter(c => !agent || c.id === agent).flatMap(c => c.messages.flatMap((m, i) => m.role === 'assistant' && m.content
    ? codeBlocks(m.content).map(b => ({ c, b, at: m.at || i, live: m.pending && b.open })) : []));
  panelItems.sort((x, y) => y.live - x.live || y.at - x.at);
  panelItems = panelItems.slice(0, 80);
  return `<div class="prow"><select class="p-agent" aria-label="Agent"><option value="">All agents on this canvas</option>${chats.map(c => `<option value="${c.id}" ${c.id === agent ? 'selected' : ''}>${esc(c.title)}</option>`).join('')}</select></div>
    ${panelItems.length ? panelItems.map((x, n) => `<div class="pcode"><div class="phead"><b>${esc(x.c.title)}</b><span>${esc(x.b.file || x.b.lang || 'text')}</span>${x.live ? '<span class="live">● writing</span>' : ''}
      <button data-goto="${x.c.id}" title="Show the chat">↗</button><button data-copy="${n}">Copy</button></div><pre><code>${esc(x.b.code)}</code></pre></div>`).join('')
    : '<p class="hint">Code the agents write shows up here, newest first, while they write it. Claude Code\'s file edits and commands (My subscriptions → claude) show up too.</p>'}`;
}
function blenderHtml() {
  const mode = S.settings.blenderMode;
  return `<div class="prow"><span class="bstat bstat-${blender.status}">● ${esc(blender.text)}</span></div>
    <div class="prow"><button class="b-start">▶ Start Blender</button><button class="b-view">⟳ Refresh view</button><button class="b-install">⬇ Install Blender</button></div>
    <div class="prow"><label>Before agents run code</label><select class="b-mode"><option value="ask" ${mode !== 'auto' ? 'selected' : ''}>Ask me</option><option value="auto" ${mode === 'auto' ? 'selected' : ''}>Don't ask</option></select></div>
    ${blender.image ? `<img class="bview" src="${blender.image}" alt="Blender viewport">` : ''}
    <details class="prun-own"><summary>Run Python in Blender yourself</summary><textarea class="b-code" rows="4" placeholder="bpy.ops.mesh.primitive_cube_add(size=2)"></textarea><button class="b-run">▶ Run</button></details>
    <h4>What the agents did</h4>
    ${blenderLog.length ? blenderLog.map(r => `<div class="pcode"><div class="phead"><b>${esc(r.agent)}</b><span>${new Date(r.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</span>
      <span class="${r.running ? 'live' : r.ok ? 'okay' : 'bad'}">${r.running ? '● running' : r.ok ? '✓ done' : '⚠ failed'}</span></div>
      <pre><code>${esc(r.code)}</code></pre>${r.output ? `<pre class="out">${esc(r.output)}</pre>` : ''}${r.error ? `<pre class="out err">${esc(r.error)}</pre>` : ''}</div>`).join('')
    : '<p class="hint">Tick <b>🧊 Can use Blender</b> in a chat (⚙ in its title bar), then ask it to build something, for example "make a low-poly tree". Each step it runs in Blender shows up here with a picture of the result.</p>'}`;
}
$('#panel').addEventListener('click', async e => {
  const t = e.target.closest('button'); if (!t) return;
  if (t.dataset.ptab) return showPanel(t.dataset.ptab);
  if (t.dataset.copy) { await navigator.clipboard.writeText(panelItems[+t.dataset.copy].b.code).catch(() => {}); return toast('Copied.'); }
  if (t.dataset.goto) { const [c, cv] = findCard(t.dataset.goto); if (c) jumpTo(c, cv); return; }
  if (t.matches('.b-start')) return blenderStart();
  if (t.matches('.b-view')) return blenderView();
  if (t.matches('.b-install')) return blenderInstall();
  if (t.matches('.b-run')) {
    const code = $('#panel .b-code').value; if (!code.trim()) return;
    document.activeElement.blur();
    await blenderRun({ title: 'You', id: '' }, code); blenderView();
  }
});
$('#panel').addEventListener('change', e => {
  if (e.target.matches('.p-agent')) { S.settings.panelAgent = e.target.value; save(); e.target.blur(); drawPanel(); }
  if (e.target.matches('.b-mode')) { S.settings.blenderMode = e.target.value; save(); e.target.blur(); }
});
// POST to the bridge (desktop app). A file or blob is sent as it is, anything else as JSON.
async function bridgeFetch(path, body) {
  const local = providerCfg('local');
  if (!local?.key) throw new Error('This needs the Mosaic desktop app, or the bridge (Settings → Providers → My subscriptions).');
  const raw = body instanceof Blob;
  let r;
  try { r = await fetch(local.base + path, { method: 'POST', headers: { authorization: `Bearer ${local.key}`, ...(raw ? {} : { 'content-type': 'application/json' }) }, body: raw ? body : JSON.stringify(body || {}) }); }
  catch { throw new Error('Could not reach the bridge. Is the Mosaic desktop app (or bridge.mjs) running?'); }
  if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error?.message || `HTTP ${r.status}`); }
  return r;
}
const blenderApi = async (path, body) => (await bridgeFetch('/blender' + path, body)).json();
const setBlender = (status, text) => { blender.status = status; blender.text = text; renderPanel(); };
async function blenderCheck() {
  try { const j = await blenderApi('', { action: 'scene' }); setBlender('on', `Connected to Blender ${j.version || ''}`); }
  catch (e) { setBlender('off', e.message); }
}
async function blenderStart() {
  setBlender('busy', 'Starting Blender…');
  try { const j = await blenderApi('/start'); setBlender('on', `Connected to Blender ${j.version || ''}`); blenderView(); return true; }
  catch (e) { setBlender('off', e.message); return false; }
}
async function blenderInstall() {
  if (!confirm('Install Blender (free, from blender.org) on this computer?\n\nWindows uses winget, a Mac uses Homebrew. Windows may ask you to allow it. This can take a few minutes.')) return;
  setBlender('busy', 'Installing Blender… this can take a few minutes.');
  try { await blenderApi('/install'); setBlender('off', 'Blender is installed. Press Start Blender.'); toast('Blender is installed.'); }
  catch (e) { setBlender('off', e.message); }
}
async function blenderView() {
  try { const j = await blenderApi('', { action: 'screenshot' }); if (j.image) { blender.image = 'data:image/png;base64,' + j.image; renderPanel(); } }
  catch {}
}
async function blenderRun(c, code) {
  const r = { agent: c.title, card: c.id, code, at: Date.now(), running: true };
  blenderLog.unshift(r); blenderLog.length = Math.min(blenderLog.length, 50);
  renderPanel();
  try {
    let j;
    try { j = await blenderApi('', { action: 'exec', code }); }
    catch (e) { if (!/not running/i.test(e.message) || !(await blenderStart())) throw e; j = await blenderApi('', { action: 'exec', code }); }
    Object.assign(r, { ok: j.ok, output: j.output || '', error: j.error || '', scene: j.scene || '' });
    if (j.ok) setBlender('on', blender.text.startsWith('Connected') ? blender.text : 'Connected to Blender');
  } catch (e) { Object.assign(r, { ok: false, error: e.message }); }
  r.running = false; renderPanel();
  return r;
}
// The agent's blender blocks run in order; it gets back the output, errors and the scene, then carries on.
async function runBlender(c, blocks, hops) {
  if (!S.settings.panel || S.settings.panelTab !== 'blender') showPanel('blender');
  const out = [];
  for (const [n, b] of blocks.entries()) {
    if (S.settings.blenderMode !== 'auto' && !confirm(`"${c.title}" wants to run this Python code in Blender:\n\n${b.code.slice(0, 1500)}${b.code.length > 1500 ? '\n…' : ''}\n\nRun it?`)) {
      out.push(`Block ${n + 1}: the user did not allow it. Ask them what they want instead.`); break;
    }
    const r = await blenderRun(c, b.code);
    out.push(`Block ${n + 1}: ${r.ok ? 'ran' : 'FAILED'}.${r.output ? `\nOutput:\n${r.output.slice(-3000)}` : ''}${r.error ? `\nError:\n${r.error.slice(-3000)}` : ''}`);
    if (!r.ok) { if (blocks.length > n + 1) out.push(`Blocks ${n + 2}-${blocks.length} were not run.`); break; }
  }
  await blenderView();
  const scene = blenderLog.find(r => r.card === c.id)?.scene;
  if (hops >= S.settings.flowMaxHops) return toast(`Blender steps stopped after ${hops} in a row (limit in Settings → Flows & agents).`);
  deliver(c, `Blender results:\n\n${out.join('\n\n')}${scene ? `\n\nScene now: ${scene}` : ''}\n\nIf the task is done, say so briefly without a blender block.`, hops + 1);
}

// ---------- organize ----------
// Groups the canvas by topic (code, design, writing, … or whatever cards share) and glides them into place.
function organize() {
  const cv = canvas(), cs = cv.cards;
  if (cs.length < 2) return toast('Add a few cards first, then press Organize.');
  if (focusId) toggleFocus(focusId);
  const before = { pos: cs.map(c => [c.id, c.x, c.y]), labels: cv.labels };
  const groups = groupCards(cs, cv.arrows);
  const origin = { x: Math.min(...cs.map(c => c.x)), y: Math.min(...cs.map(c => c.y)) };
  const { positions, labels } = layoutGroups(groups, cs, origin);
  cv.labels = labels;
  moveCards(new Map([...positions].map(([id, p]) => [id, p])), () => { zoomFit(); });
  renderLabels();
  toast(`Sorted ${cs.length} cards into ${groups.length} group${groups.length === 1 ? '' : 's'}: ${groups.map(g => g.name).join(', ')}.`, ['Undo', () => {
    cv.labels = before.labels; renderLabels();
    moveCards(new Map(before.pos.map(([id, x, y]) => [id, { x, y }])), () => zoomFit());
  }]);
}
// Glides cards to new spots; arrows follow along.
function moveCards(targets, done, ms = 420) {
  const cs = canvas().cards.filter(c => targets.has(c.id)).map(c => ({ c, x0: c.x, y0: c.y, ...targets.get(c.id) }));
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) ms = 0;
  const t0 = performance.now();
  const step = now => {
    const k = ms ? Math.min(1, (now - t0) / ms) : 1, e = k < .5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
    for (const m of cs) {
      m.c.x = Math.round(m.x0 + (m.x - m.x0) * e); m.c.y = Math.round(m.y0 + (m.y - m.y0) * e);
      const el = cardDom(m.c.id); if (el) el.style.transform = at(m.c);
    }
    drawArrows();
    if (k < 1) requestAnimationFrame(step); else { save(); done?.(); }
  };
  requestAnimationFrame(step);
}

// ---------- command palette ----------
function openPalette() {
  const actions = [
    ['💬 New chat', () => addCard('chat')], ['📝 New note', () => addCard('note')],
    ['🧩 New live card', () => addCard('html', { editing: true })], ['🌐 New web page', () => addCard('web')],
    ['🗂 New canvas', newCanvasAct], ['⚙️ Settings', () => openSettings()], ['🎨 Appearance', () => openSettings('appearance')],
    ['🔑 Providers & keys', () => openSettings('providers')], ['⤢ Fit everything', zoomFit],
    ['↶ Restore last deleted', restoreLast], ['🤝 Toggle agents talking to each other', () => { S.settings.agentsTalk = !S.settings.agentsTalk; save(); toast(S.settings.agentsTalk ? 'Agents on a canvas can now message each other.' : 'Agents no longer message each other.'); }],
    ['🎙 Voice settings', () => openSettings('voice')], ['🧰 Add from plugins', openPluginPicker], ['📣 Ask all chats', () => ACTS['ask-all']()], ['🧰 Plugins', () => openSettings('plugins')], ['⚡ Skills', () => openSettings('skills')], ['🖼 Toggle canvas only', () => { S.settings.canvasOnly = !S.settings.canvasOnly; save(); applyAppearance(); }],
    ...S.settings.quickAgents.map(q => [`＋ New ${q.label}`, () => openQuickAgent(q)]),
    ['🤖 Quick agents', () => openSettings('flows')],
    ['Organize cards by topic', () => organize()], ['Clear group labels', () => { canvas().labels = []; save(); renderLabels(); }], ['Monthly goals', () => openGoals()], ['Design your own widget', () => openWidgetDesigner()], ['Weather widget', () => ACTS['w-weather']()], ['Clock widget', () => ACTS['w-clock']()], ['Calendar widget', () => ACTS['w-calendar']()],
    ['💻 Code panel', () => showPanel('code')], ['🧊 Blender panel', () => showPanel('blender')], ['▶ Start Blender', () => { showPanel('blender'); blenderStart(); }],
    ...Object.keys(THEMES).map(t => [`Theme: ${t}`, () => { S.settings.theme = t; S.settings.accent = ''; save(); applyAppearance(); }]),
  ].map(([label, fn]) => ({ label, hint: 'action', fn }));
  const items = [...S.canvases.flatMap(cv => cv.cards.map(c => ({
    label: `${{ chat: '💬', note: '📝', html: '🧩', web: '🌐' }[c.type]} ${c.title}`, hint: cv.name,
    text: c.type === 'chat' ? c.messages.map(m => m.shown ?? m.content ?? '').join(' ') : (c.text || c.code || c.url || ''),
    fn: () => jumpTo(c, cv),
  }))), ...S.canvases.map(cv => ({ label: `🗂 ${cv.name}`, hint: 'canvas', fn: () => { S.active = cv.id; focusId = null; save(); render(); } })), ...actions];
  const sheet = openModal('<div class="palette"><input placeholder="Jump to a card, canvas or action… (searches chat text too)" aria-label="Search"><ul></ul></div>');
  const inp = sheet.querySelector('input'), ul = sheet.querySelector('ul');
  let shown = [], idx = 0;
  const draw = () => {
    const q = inp.value.toLowerCase();
    shown = items.filter(i => (i.label + ' ' + (i.text || '')).toLowerCase().includes(q)).slice(0, 60);
    idx = Math.min(idx, Math.max(0, shown.length - 1));
    ul.innerHTML = shown.map((i, n) => `<li class="${n === idx ? 'on' : ''}" data-n="${n}">${esc(i.label)} <small>${esc(i.hint)}</small></li>`).join('');
  };
  const pick = n => { const i = shown[n]; if (i) { closeModal(); i.fn(); } };
  inp.oninput = () => { idx = 0; draw(); };
  inp.onkeydown = e => {
    if (e.key === 'ArrowDown') { idx = Math.min(idx + 1, shown.length - 1); draw(); e.preventDefault(); }
    if (e.key === 'ArrowUp') { idx = Math.max(idx - 1, 0); draw(); e.preventDefault(); }
    if (e.key === 'Enter') pick(idx);
  };
  ul.onclick = e => { const li = e.target.closest('li'); if (li) pick(+li.dataset.n); };
  draw(); inp.focus();
}
async function newCanvasAct() { const n = await ask('Canvas name', `Canvas ${S.canvases.length + 1}`); if (!n) return; const c = newCanvas(n); S.canvases.push(c); S.active = c.id; focusId = null; save(); render(); }

// ---------- global wiring ----------
const ACTS = {
  'new-chat': () => addCard('chat'), 'new-note': () => addCard('note'), 'new-html': () => addCard('html', { editing: true }),
  'new-web': async () => { const u = await ask('Web address', 'https://'); if (u) addCard('web', { url: /^https?:\/\//.test(u) ? u : 'https://' + u, title: u.replace(/^https?:\/\//, '').slice(0, 30) }); },
  'new-canvas': newCanvasAct, 'from-plugins': openPluginPicker,
  'ask-all': async () => {
    const chats = canvas().cards.filter(k => k.type === 'chat');
    if (!chats.length) return toast('There are no chats on this canvas yet.');
    const t = await ask(`Ask all ${chats.length} chats on this canvas the same thing`, '');
    if (t?.trim()) chats.forEach(c => deliver(c, t.trim(), 0));
  }, palette: openPalette, settings: () => openSettings(),
  panel: () => { S.settings.panel = !S.settings.panel; save(); renderPanel(); },
  'w-weather': async () => { const city = (await ask('Weather for which city?', ''))?.trim(); if (city) addWidget(`Weather · ${city}`, weatherWidget(city), 380, 260); },
  'w-clock': async () => { const z = await ask('Time zone (leave empty for your own), e.g. Europe/Zurich or America/New_York', ''); if (z !== null && z !== undefined) addWidget(z.trim() ? `Clock · ${z.trim()}` : 'Clock', clockWidget(z.trim()), 300, 190); },
  goals: () => openGoals(),
  'w-calendar': () => addWidget('Calendar', calendarWidget(), 320, 300),
  'w-timer': () => addWidget('Focus timer', handyCard('Focus timer'), 300, 260),
  'w-checklist': () => addWidget('Checklist', handyCard('Checklist'), 320, 340),
  'w-empty': () => addCard('html', { editing: true, widget: true }),
  'w-design': () => openWidgetDesigner(),
  'zoom-in': () => zoomBy(1.25),
  'zoom-out': () => zoomBy(1 / 1.25),
  organize: () => organize(),
  'zoom-fit': zoomFit,
};
document.addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) ACTS[b.dataset.act]?.(); });
// Narrow windows: ☰ opens the sidebar; any button in it, or a click elsewhere, closes it.
const setNav = open => { document.body.classList.toggle('nav-open', open); $('#nav-btn').setAttribute('aria-expanded', open); };
$('#nav-btn').onclick = e => { e.stopPropagation(); setNav(!document.body.classList.contains('nav-open')); };
document.addEventListener('click', e => { if (document.body.classList.contains('nav-open') && (!e.target.closest('#sidebar') || e.target.closest('button'))) setNav(false); });
// Typing sound (Settings → Appearance). Only for keys that type or edit text, never for shortcuts.
document.addEventListener('keydown', e => {
  const kind = S.settings.typingSound;
  if (kind === 'off' || e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return;
  if (!e.target.closest?.('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]), textarea, [contenteditable="true"]')) return;
  if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Enter' || e.key === 'Delete') playKey(kind, S.settings.typingVolume, e.key === ' ' || e.key === 'Enter' || e.key === 'Backspace');
}, true);
document.addEventListener('keydown', e => {
  const typing = e.target.closest('input, textarea, select, [contenteditable="true"]');
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'k') { e.preventDefault(); openPalette(); }
  else if (e.key === 'Escape') { if (!$('#modal').hidden) closeModal(); else if (focusId) toggleFocus(focusId); closeMenu(); }
  else if (mod && e.key === '\\') { S.settings.canvasOnly = !S.settings.canvasOnly; save(); applyAppearance(); }
  else if (mod && e.key === ',') { e.preventDefault(); openSettings(); }
  else if (mod && e.key.toLowerCase() === 'j') { e.preventDefault(); ACTS.panel(); }
  else if (mod && e.key.toLowerCase() === 'm') {
    e.preventDefault();
    const c = dictation?.card || findCard(e.target.closest('.card')?.dataset.id || selected)[0];
    if (c?.type === 'chat') toggleDictation(c); else toast('Click a chat first, then press Ctrl+M.');
  }
  else if (typing) return;
  else if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); restoreLast(); }
  else if ((e.key === 'Delete' || e.key === 'Backspace') && selected) deleteCard(selected);
  else if (e.key === 'f' && selected) toggleFocus(selected);
  else if (e.key === 'n') addCard('chat');
});

applyAppearance();
render();
checkScheduled();
if (needsAcceptance()) openGate(); else afterGate();
