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
