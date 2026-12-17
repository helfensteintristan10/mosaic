// "Organize": groups the cards on a canvas by what they are about, then lays the groups out side by side.
// Works offline: known topics come from keywords (English and German), any other topic from words cards share.

const TOPICS = [
  ['Code', 'code coding coder program programming developer function bug bugs debug api javascript typescript python java rust golang html css react vue svelte node backend frontend server database sql deploy git github repo compile script refactor endpoint library framework npm build test tests unittest terminal software webapp website programmieren programmierer funktion fehler entwickl'],
  ['Design', 'design designer ui ux logo color colour colors palette figma layout font typography mockup wireframe brand branding icon icons illustration poster style styling visual gestaltung farbe farben entwurf schrift'],
  ['3D', 'blender 3d mesh sculpt texture render rendering modeling modelling lowpoly scene animation unity unreal vertex shader'],
  ['Writing', 'write writing writer essay story stories blog article copy copywriting poem poetry email letter newsletter translate translation grammar proofread caption speech novel chapter schreib text texte geschichte brief aufsatz übersetz gedicht'],
  ['Research', 'research analyze analyse analysis compare comparison study studies source sources paper papers facts summary summarize evidence investigate recherche vergleich quelle studie zusammenfass'],
  ['Planning', 'plan planning goal goals strategy marketing sales business budget schedule roadmap todo meeting project launch startup pitch ziel ziele planung plan strategie projekt verkauf'],
  ['Data', 'data dataset chart charts graph spreadsheet csv excel statistics stats dashboard metrics analytics daten tabelle statistik'],
  ['Widgets', 'weather clock calendar timer wetter uhr kalender'],
].map(([name, words]) => [name, words.split(' ')]);

const STOP = new Set('chat chats note notes card cards web copy the and for with that this from your you are was were have has will would could should what when where which into about there their them then than just only also very more most some such make made like want need please help here able each other these those über und oder aber nicht eine einen einem einer dass wird werden kann können sind ist mit von für auf aus bei nach wie was wer noch auch nur sehr mehr hier ich du wir ihr sie der die das den dem des ein'.split(' '));

export const words = text => (String(text || '').toLowerCase().match(/[\p{L}\p{N}]+/gu) || []);
const hit = (w, kw) => kw.length >= 4 ? w.startsWith(kw) : w === kw;

// The text a card is about, most telling parts weighted most: [text, weight].
export function cardText(c) {
  // What you ask a chat says more about its topic than what the AI happens to answer.
  const msgs = (c.messages || []).slice(-8), said = role => msgs.filter(m => m.role === role).map(m => String(m.content || '')).join(' ').slice(-3000);
  const answers = said('assistant');
  const langs = [...String(answers + (c.code || '')).matchAll(/```(\w+)/g)].map(m => m[1]).join(' ');
  return [
    [c.title, 3], [c.system, 2], [said('user'), 1.5], [answers, 0.5], [c.text, 1], [c.url, 2],
    [c.type === 'html' ? (c.code || '').slice(0, 1500) : '', 0.3],
    [langs && langs.split(' ').filter(l => l !== 'blender').length ? 'code ' + langs : '', 1.5],
    [c.blender ? 'blender 3d' : '', 3],
  ].filter(([t]) => t);
}

export function topicOf(c) {
  if (c.widget) return 'Widgets';
  const score = new Map();
  for (const [text, wt] of cardText(c)) {
    const seen = new Map();
    for (const w of words(text)) for (const [name, kws] of TOPICS) {
      if (!kws.some(k => hit(w, k))) continue;
      const n = (seen.get(name) || 0) + 1; seen.set(name, n);
      if (n <= 5) score.set(name, (score.get(name) || 0) + wt); // a long chat can't win on repetition alone
    }
  }
  let best = null, top = 1.5;
  for (const [name] of TOPICS) if ((score.get(name) || 0) > top) { best = name; top = score.get(name); }
  return best;
}

// Word bag for cards that match no known topic.
function bag(c) {
  const m = new Map();
  for (const [text, wt] of cardText(c)) for (const w of words(text)) if (w.length > 3 && !STOP.has(w) && !/^\d+$/.test(w)) m.set(w, (m.get(w) || 0) + wt);
  return m;
}
function cosine(a, b) {
  let dot = 0, na = 0, nb = 0;
  for (const [w, v] of a) { na += v * v; if (b.has(w)) dot += v * b.get(w); }
  for (const v of b.values()) nb += v * v;
  return dot / (Math.sqrt(na * nb) || 1);
}

// Returns [{ name, ids }], biggest groups first, "Other" last.
export function groupCards(cards, arrows = []) {
  const topic = new Map(cards.map(c => [c.id, topicOf(c)]));
  // A card with no clear topic joins the topic of a card it is connected to by an arrow.
  for (let changed = true; changed;) {
    changed = false;
    for (const a of arrows) for (const [x, y] of [[a.from, a.to], [a.to, a.from]]) {
      if (topic.has(x) && topic.has(y) && !topic.get(x) && topic.get(y)) { topic.set(x, topic.get(y)); changed = true; }
    }
  }
  const groups = new Map();
  const add = (name, id) => { if (!groups.has(name)) groups.set(name, []); groups.get(name).push(id); };
  const rest = [];
  for (const c of cards) topic.get(c.id) ? add(topic.get(c.id), c.id) : rest.push(c);
  // Any other topic: cards that share enough words form a group, named after their most shared word.
  const bags = new Map(rest.map(c => [c.id, bag(c)]));
  const left = [...rest];
  while (left.length) {
    const seed = left.shift(), members = [seed];
    for (let i = 0; i < left.length; i++) if (members.some(m => cosine(bags.get(m.id), bags.get(left[i].id)) >= 0.2)) { members.push(...left.splice(i, 1)); i = -1; }
    if (members.length < 2) { add('Other', seed.id); continue; }
    const common = new Map();
    for (const m of members) for (const [w, v] of bags.get(m.id)) common.set(w, (common.get(w) || 0) + Math.min(v, 3) * 10 + 1);
    const word = [...common].filter(([w]) => members.filter(m => bags.get(m.id).has(w)).length >= 2).sort((a, b) => b[1] - a[1])[0]?.[0] || 'Group';
    let name = word[0].toUpperCase() + word.slice(1);
    while (groups.has(name)) name += ' ·';
    members.forEach(m => add(name, m.id));
  }
  return [...groups].map(([name, ids]) => ({ name, ids }))
    .sort((a, b) => (a.name === 'Other') - (b.name === 'Other') || b.ids.length - a.ids.length);
}

// Positions for each card (sizes stay as they are) and a label above each group.
export function layoutGroups(groups, cards, origin = { x: 0, y: 0 }, gap = 32, groupGap = 120) {
  const byId = new Map(cards.map(c => [c.id, c]));
  const blocks = groups.map(g => {
    const cs = g.ids.map(id => byId.get(id)).filter(Boolean);
    const cols = cs.length <= 3 ? cs.length : Math.ceil(Math.sqrt(cs.length));
    const pos = []; let x = 0, y = 0, rowH = 0, w = 0;
    cs.forEach((c, i) => {
      if (i && i % cols === 0) { x = 0; y += rowH + gap; rowH = 0; }
      pos.push([c.id, x, y]); x += c.w + gap; rowH = Math.max(rowH, c.h); w = Math.max(w, x - gap);
    });
    return { name: g.name, pos, w, h: y + rowH };
  });
  const area = blocks.reduce((s, b) => s + (b.w + groupGap) * (b.h + groupGap), 0);
  const maxW = Math.max(Math.sqrt(area) * 1.6, ...blocks.map(b => b.w));
  const out = new Map(), labels = [];
  let x = 0, y = 0, rowH = 0;
  for (const b of blocks) {
    if (x && x + b.w > maxW) { x = 0; y += rowH + groupGap; rowH = 0; }
    const bx = origin.x + x, by = origin.y + y + 44;
    labels.push({ text: b.name, x: bx, y: by - 40, count: b.pos.length });
    for (const [id, px, py] of b.pos) out.set(id, { x: bx + px, y: by + py });
    x += b.w + groupGap; rowH = Math.max(rowH, b.h + 44);
  }
  return { positions: out, labels };
}
