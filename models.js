// Finding a newer version of the same model: "gpt-6.3-astra" → "gpt-6.4-astra", "claude-opus-5-5" → "claude-opus-5-6".
// Only the version number may differ: "mini", "preview" or a date in the name make it a different model.

// "codex:gpt-6.3-astra" → ["codex:", "gpt-6.3-astra"]; "openai/gpt-6.3-astra" → ["openai/", "gpt-6.3-astra"]
const split = name => { const m = String(name || '').match(/^(.*[:/])?([^:/]+)$/); return m ? [m[1] || '', m[2]] : ['', '']; };

// "gpt-6.3-astra" → { family: "gpt-#-astra", version: [6, 3], dots: true }. Null when there is no version number.
export function versionOf(base) {
  const segs = String(base).toLowerCase().split('-');
  const isNum = s => /^\d{1,3}(\.\d{1,3})*$/.test(s); // longer numbers are dates or snapshots, not versions
  const i = segs.findIndex(isNum);
  if (i < 0) return null;
  let j = i; while (j < segs.length && isNum(segs[j])) j++;
  const run = segs.slice(i, j);
  return { family: [...segs.slice(0, i), '#', ...segs.slice(j)].join('-'), version: run.join('.').split('.').map(Number), dots: run.some(s => s.includes('.')) };
}
const cmp = (a, b) => { for (let k = 0; k < Math.max(a.length, b.length); k++) { const d = (a[k] || 0) - (b[k] || 0); if (d) return d; } return 0; };

// The newest model in `available` of the same family as `model`, newer than it; null if there is none.
// rename: the catalog spells names differently from where the model is used (OpenRouter writes "claude-opus-5.5",
// Claude Code wants "claude-opus-5-5"), so the result is written the way `model` is.
export function newerModel(model, available, { rename = false } = {}) {
  const [prefix, base] = split(model), cur = versionOf(base);
  if (!cur) return null;
  let best = null;
  for (const name of available) {
    const v = versionOf(split(name)[1]);
    if (v && v.family === cur.family && cmp(v.version, cur.version) > 0 && (!best || cmp(v.version, best.v.version) > 0)) best = { name, v };
  }
  if (!best) return null;
  if (!rename) return prefix + split(best.name)[1];
  // shortcut: Claude names use dashes ("5-5"), everything else dots ("6.4"); upgrade if a provider mixes styles in one family.
  const sep = cur.dots || !/^claude/.test(base) ? '.' : '-';
  return prefix + cur.family.replace('#', best.v.version.join(sep));
}
