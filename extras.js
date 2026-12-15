// Small helpers for "send later" and "read aloud".

// "30" / "30m" / "2h" / "1h30m" → from now; "14:30" → the next time the clock says so. Returns ms or null.
export function parseWhen(input, now = Date.now()) {
  const s = String(input || '').trim().toLowerCase();
  let m = s.match(/^(\d{1,2})[:.](\d{2})$/);
  if (m) {
    const [h, min] = [+m[1], +m[2]];
    if (h > 23 || min > 59) return null;
    const d = new Date(now); d.setHours(h, min, 0, 0);
    if (d.getTime() <= now) d.setDate(d.getDate() + 1);
    return d.getTime();
  }
  m = s.match(/^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?$/);
  if (s && m && (m[1] || m[2])) return now + ((+m[1] || 0) * 60 + (+m[2] || 0)) * 60000;
  if (/^\d+$/.test(s)) return now + +s * 60000;
  return null;
}

// Markdown → words worth hearing: code is skipped, symbols and link targets dropped.
export function speakable(md) {
  return String(md || '')
    .replace(/```[\s\S]*?(```|$)/g, ' (code) ')
    .replace(/`([^`]*)`/g, '$1')
    .replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
    .replace(/^\s*(#{1,6}|>|[-*]|\d+[.)])\s+/gm, '')
    .replace(/[*_~]{1,3}/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// Monthly goals. "2026-12" for the month a date falls in.
export const monthKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
export function goalsPrompt(goals, month) {
  const open = goals.filter(g => g.month === month);
  if (!open.length) return '';
  const name = new Date(month + '-15').toLocaleDateString('en', { month: 'long', year: 'numeric' });
  return `The user's goals for ${name}:\n${open.map(g => `- [${g.done ? 'x' : ' '}] ${g.text}`).join('\n')}\nKeep these in mind and help the user reach them when it fits. When you have fully finished one of these goals, write a line "@@goal done: " followed by the goal's exact text, and Mosaic will tick it off.`;
}
// Goals an answer says are finished, matched to the open goals' text (case and spaces ignored).
export function parseGoalsDone(text, goals) {
  const norm = s => s.toLowerCase().replace(/\s+/g, ' ').trim();
  const said = [...String(text).matchAll(/^@@goal done:\s*(.+)$/gim)].map(m => norm(m[1]));
  return goals.filter(g => !g.done && said.includes(norm(g.text)));
}
