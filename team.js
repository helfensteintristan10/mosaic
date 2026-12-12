// Agents talking to each other: each chat on a canvas learns who the others are,
// and a line "@@Name: message" in its answer is delivered to that agent.

export function teamPrompt(self, peers) {
  const roster = peers.map(p => `- ${p.title} (${p.label})`).join('\n');
  return `You are "${self}", one of several AI agents sharing a workspace with a human. The other agents:\n${roster}\n\n`
    + 'You can write to them in text, each on its own line, at the end of your answer:\n'
    + '@@Agent name: message        (information or a question; they may answer you)\n'
    + '@@task Agent name: what to do (a task; when they finish, their result comes back to you automatically)\n'
    + 'A message runs on until the next @@ line or the end of your answer. '
    + 'Only write to another agent when it really helps, and stop once the work is done. '
    + 'Messages reach you as "Message from <name>", tasks as "Task from <name>", results as "Result of your task from <name>".';
}

// Returns [{ to, text, task }], one per recipient and kind; names not in `names` are ignored.
export function parseAgentMessages(text, names) {
  const out = [];
  let cur = null;
  for (const line of String(text).split('\n')) {
    const m = line.match(/^\s*@@(task\s+)?([^:\n]{1,80}):\s?(.*)$/i);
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
