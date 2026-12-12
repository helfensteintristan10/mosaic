// Agents talking to each other: each chat on a canvas learns who the others are,
// and a line "@@Name: message" in its answer is delivered to that agent.

export function teamPrompt(self, peers) {
  const roster = peers.map(p => `- ${p.title} (${p.label})`).join('\n');
  return `You are "${self}", one of several AI agents sharing a workspace with a human. The other agents:\n${roster}\n\n`
    + 'To send a message to another agent, start a line with:\n@@Agent name: your message\n'
    + 'The message runs on until the next @@ line or the end of your answer, so put it last. '
    + 'Only message another agent when it really helps the task, and stop once the task is done. '
    + 'Messages from other agents reach you as "Message from <name>".';
}

// Returns [{ to, text }], one per recipient; names not in `names` are ignored.
export function parseAgentMessages(text, names) {
  const out = [];
  let cur = null;
  for (const line of String(text).split('\n')) {
    const m = line.match(/^\s*@@([^:\n]{1,80}):\s?(.*)$/);
    if (m) {
      const to = names.find(n => n.toLowerCase() === m[1].trim().toLowerCase());
      if (!to) { cur = null; continue; }
      cur = out.find(o => o.to === to);
      if (cur) cur.text += '\n\n' + m[2]; else out.push(cur = { to, text: m[2] });
    } else if (cur) cur.text += '\n' + line;
  }
  return out.map(o => ({ ...o, text: o.text.trim() })).filter(o => o.text);
}
