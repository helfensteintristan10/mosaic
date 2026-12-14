// Agents talking to each other: each chat on a canvas learns who the others are,
// and a line "@@Name: message" in its answer is delivered to that agent.

export function teamPrompt(self, peers) {
  const roster = peers.length ? peers.map(p => `- ${p.title} (${p.label})`).join('\n') : '(none yet)';
  return `You are "${self}", one of the AI agents sharing a workspace with a human. The other agents:\n${roster}\n\n`
    + 'You can write to them in text, each on its own line, at the end of your answer:\n'
    + '@@Agent name: message        (information or a question; they may answer you)\n'
    + '@@task Agent name: what to do (a task; when they finish, their result comes back to you automatically)\n'
    + '@@new Agent name: their role  (creates a new agent with that role; you can give it a task in the same answer)\n'
    + 'A message runs on until the next @@ line or the end of your answer. '
    + 'Only write to or create another agent when it really helps, and stop once the work is done. '
    + 'Messages reach you as "Message from <name>", tasks as "Task from <name>", results as "Result of your task from <name>".';
}

// "@@new Name: role" lines → [{ title, system }]; the role may run on over the next lines.
export function parseSpawns(text) {
  const out = [];
  let cur = null;
  for (const line of String(text).split('\n')) {
    const m = line.match(/^\s*@@new\s+([^:\n]{1,40}):\s?(.*)$/i);
    if (m) out.push(cur = { title: m[1].trim(), system: m[2] });
    else if (/^\s*@@/.test(line)) cur = null;
    else if (cur) cur.system += '\n' + line;
  }
  return out.map(s => ({ ...s, system: s.system.trim() })).filter(s => s.title);
}

// Returns [{ to, text, task }], one per recipient and kind; names not in `names` are ignored.
export function parseAgentMessages(text, names) {
  const out = [];
  let cur = null;
  for (const line of String(text).split('\n')) {
    const m = line.match(/^\s*@@(task\s+)?([^:\n]{1,80}):\s?(.*)$/i);
    if (/^\s*@@new\s/i.test(line)) { cur = null; continue; }
    if (m) {
      const task = !!m[1];
      const to = names.find(n => n.toLowerCase() === m[2].trim().toLowerCase());
      if (!to) { cur = null; continue; }
      cur = out.find(o => o.to === to && o.task === task);
      if (cur) cur.text += '\n\n' + m[3]; else out.push(cur = { to, text: m[3], task });
    } else if (cur) cur.text += '\n' + line;
  }
  return out.map(o => ({ ...o, text: o.text.trim() })).filter(o => o.text);
}
