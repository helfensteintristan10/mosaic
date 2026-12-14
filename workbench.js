// The right-hand panel's helpers: pull code out of agents' answers, and the Blender instructions for agents.

// Every fenced block in a reply, including one still being written (open: true).
// The text after the language on the fence line, if any, is the file name ("```js src/app.js").
export function codeBlocks(text) {
  const out = [];
  const re = /(?:^|\n)```([\w+#.-]*)[ \t]*([^\n]*)\n([\s\S]*?)(\n```|$)/g;
  for (let m; (m = re.exec(String(text || '')));) {
    out.push({ lang: m[1].toLowerCase(), file: m[2].trim(), code: m[3], open: !m[4] });
    if (!m[4]) break;
  }
  return out;
}

export const blenderBlocks = text => codeBlocks(text).filter(b => b.lang === 'blender' && !b.open && b.code.trim());

export const BLENDER_PROMPT = `You can work in Blender, which is open on the user's computer. To change the scene, write Blender Python (bpy) in a code block whose language is "blender":

\`\`\`blender
import bpy
bpy.ops.mesh.primitive_uv_sphere_add(radius=1, location=(0, 0, 1))
\`\`\`

Mosaic runs each blender block in Blender, in order, and then sends you what it printed, any error, and a list of the objects in the scene. Keep each block small and check the result before the next step. "bpy" is already imported and variables stay between blocks. Use print() to see values. Do not write blender blocks unless you mean to run them.`;

// Claude Code's file edits and commands, shown as code so the Code panel (and the chat) shows what it is doing.
const EXT = { js: 'js', mjs: 'js', ts: 'ts', tsx: 'tsx', jsx: 'jsx', py: 'python', html: 'html', css: 'css', json: 'json', md: 'markdown', sh: 'bash', rs: 'rust', go: 'go', java: 'java', cs: 'csharp', cpp: 'cpp', c: 'c', rb: 'ruby', php: 'php', yml: 'yaml', yaml: 'yaml', sql: 'sql' };
const fence = (lang, file, code) => `\n\`\`\`${lang}${file ? ' ' + file : ''}\n${String(code).replace(/```/g, '`​``').slice(0, 20000)}\n\`\`\`\n`;
export function toolUseText(b) {
  const i = b.input || {}, file = i.file_path || i.path || '';
  const lang = EXT[file.split('.').pop()?.toLowerCase()] || '';
  if (b.name === 'Write') return `\n✏️ Wrote \`${file}\`` + fence(lang, file, i.content ?? '');
  if (b.name === 'Edit') return `\n✏️ Edited \`${file}\`` + fence('diff', file, diff(i.old_string, i.new_string));
  if (b.name === 'MultiEdit') return `\n✏️ Edited \`${file}\`` + fence('diff', file, (i.edits || []).map(e => diff(e.old_string, e.new_string)).join('\n…\n'));
  if (b.name === 'Bash') return `\n▶ Ran` + fence('bash', '', i.command ?? '');
  return '';
}
const diff = (a = '', b = '') => [...String(a).split('\n').map(l => '- ' + l), ...String(b).split('\n').map(l => '+ ' + l)].join('\n');
