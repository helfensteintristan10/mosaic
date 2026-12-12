// Skills (Claude-style SKILL.md: name + description + instructions) and plugins
// (bundles of skills, agent templates, card templates and a look). Plugins are data,
// never code, so installing one can't read your keys.

export const slug = s => String(s || '').toLowerCase().trim().replace(/[^\w-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60);
const str = (v, max) => String(v ?? '').slice(0, max);

// SKILL.md → { name, description, text }. Front matter is optional.
export function parseSkillMd(md, fallbackName = 'skill') {
  const src = String(md).replace(/^﻿/, '');
  const m = src.match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/);
  const meta = {};
  if (m) for (const line of m[1].split(/\r?\n/)) {
    const kv = line.match(/^([\w-]+):\s*(.*)$/);
    if (kv) meta[kv[1].toLowerCase()] = kv[2].trim().replace(/^(['"])(.*)\1$/, '$2');
  }
  return { name: slug(meta.name || fallbackName) || 'skill', description: str(meta.description, 1000), text: (m ? m[2] : src).trim() };
}
export function toSkillMd(s) {
  return `---\nname: ${s.name}\ndescription: ${(s.description || '').replace(/\n/g, ' ')}\n---\n\n${s.text || ''}\n`;
}

// Plugin CSS may restyle the app but not load anything from the network.
export const safeCss = css => str(css, 50000).replace(/@import[^;]*;?/gi, '').replace(/url\s*\([^)]*\)/gi, 'none');

// Check and clean a plugin file from outside (a trust boundary).
export function validatePlugin(p) {
  if (!p || typeof p !== 'object' || Array.isArray(p)) throw new Error('A plugin must be a JSON object.');
  const name = str(p.name, 80).trim();
  if (!name) throw new Error('The plugin has no "name".');
  const list = (v, n) => (Array.isArray(v) ? v.slice(0, n) : []).filter(x => x && typeof x === 'object');
  return {
    id: slug(p.id || name),
    name,
    version: str(p.version || '1.0.0', 20),
    description: str(p.description, 500),
    author: str(p.author, 80),
    skills: list(p.skills, 100).map(s => ({ name: slug(s.name), description: str(s.description, 1000), text: str(s.text || s.instructions, 50000), auto: s.auto !== false })).filter(s => s.name && s.text),
    agents: list(p.agents, 50).map(a => ({ title: str(a.title || a.name, 60) || 'Agent', system: str(a.system, 20000), provider: str(a.provider, 60), model: str(a.model, 120) })),
    cards: list(p.cards, 50).map(c => ({ title: str(c.title, 60) || 'Card', html: str(c.html, 500000) })).filter(c => c.html),
    css: safeCss(p.css),
  };
}

// The AI may load a skill on its own by answering with this line.
export function skillsPrompt(skills) {
  if (!skills.length) return '';
  return 'You have skills: instructions for particular jobs, loaded on demand.\n'
    + skills.map(s => `- ${s.name}: ${s.description || '(no description)'}`).join('\n')
    + '\nWhen one fits the request, answer with only this line and nothing else:\n@@skill <name>\nYou will then get its instructions. Don\'t load a skill you already have.';
}
export function parseSkillRequest(text, names) {
  const m = String(text).match(/^\s*@@skill\s+([\w-]+)\s*$/im);
  return m ? names.find(n => n === m[1].toLowerCase()) || null : null;
}

// Plugins that ship with Mosaic. Turn them on in Settings → Plugins.
export const CATALOG = [
  {
    id: 'code-team', name: 'Code team', version: '1.0.0', author: 'Mosaic',
    description: 'A planner, a coder and a reviewer who hand work to each other, plus skills for reviews and tests.',
    agents: [
      { title: 'Planner', system: 'You turn the request into a short numbered plan, then hand the building to Coder with an @@task line. When the result comes back, send it to Reviewer with an @@task line, and finally sum up for the human.' },
      { title: 'Coder', system: 'You write complete, working code for the task you get. Keep it simple and explain in one or two lines what you built.' },
      { title: 'Reviewer', system: 'You review code for bugs, security problems and missing edge cases. List real problems first, most serious first, then small suggestions. Say plainly when it is good to go.' },
    ],
    skills: [
      { name: 'code-review', description: 'Review code for bugs, security and edge cases', text: 'Review the code. For each problem give: where, what goes wrong, a concrete input that triggers it, and the fix. Order by severity. End with a one-line verdict.' },
      { name: 'write-tests', description: 'Write tests for given code', text: 'Write focused tests for the code: the main path, edge cases (empty, huge, invalid input) and one test per bug fixed. Use the testing style already used in the project, or the standard library.' },
    ],
  },
  {
    id: 'writing-studio', name: 'Writing studio', version: '1.0.0', author: 'Mosaic',
    description: 'A writer and an editor, plus skills for summaries and plain language.',
    agents: [
      { title: 'Writer', system: 'You write clear, lively drafts. When a draft is done, send it to Editor with an @@task line.' },
      { title: 'Editor', system: 'You edit for clarity and tone: cut filler, fix grammar, keep the author\'s voice. Return the edited text, then up to three notes.' },
    ],
    skills: [
      { name: 'summarize', description: 'Summarise long text into key points', text: 'Summarise in at most 5 bullet points, most important first. Keep numbers and names exact. End with one line: what to do next, if anything.' },
      { name: 'plain-language', description: 'Rewrite text so anyone understands it', text: 'Rewrite in plain language: short sentences, everyday words, explain any technical term in a few words. Keep every fact.' },
    ],
  },
  {
    id: 'handy-cards', name: 'Handy cards', version: '1.0.0', author: 'Mosaic',
    description: 'Ready-made live cards: a focus timer and a checklist.',
    cards: [
      { title: 'Focus timer', html: '<style>body{font:16px system-ui;text-align:center;margin:0;padding:20px;background:#111;color:#eee}b{font-size:56px;display:block;margin:10px}button{font:inherit;padding:6px 14px;margin:4px;border-radius:8px;border:0;cursor:pointer}</style><b id=t>25:00</b><button onclick="go(25)">Focus 25</button><button onclick="go(5)">Break 5</button><button onclick="clearInterval(i);t.textContent=\'25:00\'">Reset</button><script>let i,e;function go(m){clearInterval(i);e=Date.now()+m*6e4;i=setInterval(()=>{let s=Math.max(0,Math.round((e-Date.now())/1e3));t.textContent=String(s/60|0).padStart(2,0)+":"+String(s%60).padStart(2,0);if(!s){clearInterval(i);document.body.style.background="#264";}},250);document.body.style.background="#111"}</script>' },
      { title: 'Checklist', html: '<style>body{font:15px system-ui;margin:0;padding:12px}li{list-style:none;padding:4px 0}input[type=text]{width:70%;padding:6px}.done{text-decoration:line-through;opacity:.5}</style><form onsubmit="add(event)"><input type=text id=n placeholder="New item…"> <button>Add</button></form><ul id=l></ul><script>function add(e){e.preventDefault();if(!n.value.trim())return;const li=document.createElement("li");li.innerHTML="<label><input type=checkbox> </label>";li.querySelector("label").append(n.value);li.querySelector("input").onchange=x=>li.classList.toggle("done",x.target.checked);l.append(li);n.value=""}</script>' },
    ],
  },
  {
    id: 'neon-skin', name: 'Neon skin', version: '1.0.0', author: 'Mosaic',
    description: 'A glowing neon look for cards and arrows.',
    css: '.card{box-shadow:0 0 0 1px var(--accent),0 0 24px color-mix(in srgb,var(--accent) 45%,transparent)!important}#arrows path{filter:drop-shadow(0 0 4px var(--accent))}.card header{background:linear-gradient(90deg,color-mix(in srgb,var(--accent) 25%,transparent),transparent)}',
  },
];
