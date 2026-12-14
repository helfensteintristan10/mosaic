// Computer control: runs an AI's mouse / keyboard / screenshot actions on this computer.
// Action names and inputs follow Anthropic's computer use toolset (computer_toolset_20260801);
// OpenAI's computer tool actions are translated into the same names by fromOpenAI().
// The desktop app gives createComputer() the real screen and input (io); tests give it fakes.

// Screenshots must fit the models' image limits (docs: 1568 px long edge, ~1.15 MP works for every model).
export function fitSize(w, h, maxEdge = 1568, maxPixels = 1_150_000) {
  const s = Math.min(1, maxEdge / Math.max(w, h), Math.sqrt(maxPixels / (w * h)));
  return { width: Math.round(w * s), height: Math.round(h * s) };
}

// xdotool-style names the models use ("Return", "ctrl+s", "alt+Tab", "Page_Down") → libnut key names.
const KEY_ALIASES = {
  return: 'enter', enter: 'enter', kp_enter: 'enter', tab: 'tab', escape: 'escape', esc: 'escape', backspace: 'backspace',
  delete: 'delete', del: 'delete', insert: 'insert', home: 'home', end: 'end', page_up: 'pageup', pageup: 'pageup', prior: 'pageup',
  page_down: 'pagedown', pagedown: 'pagedown', next: 'pagedown', up: 'up', down: 'down', left: 'left', right: 'right',
  arrowup: 'up', arrowdown: 'down', arrowleft: 'left', arrowright: 'right', space: 'space', ' ': 'space',
  caps_lock: 'caps_lock', capslock: 'caps_lock', print: 'printscreen', menu: 'menu',
  minus: '-', equal: '=', comma: ',', period: '.', slash: '/', backslash: '\\', semicolon: ';', apostrophe: "'", grave: '`',
  bracketleft: '[', bracketright: ']',
};
const MODIFIERS = { ctrl: 'control', control: 'control', shift: 'shift', alt: 'alt', option: 'alt', cmd: 'cmd', command: 'cmd', meta: 'meta', super: 'super', win: 'super' };

export function parseKeys(combo, platform = process.platform) {
  const parts = String(combo || '').split('+').map(p => p.trim()).filter(Boolean);
  if (!parts.length) throw new Error('No key given.');
  const mod = m => { const v = MODIFIERS[m.toLowerCase()]; return v === 'super' || v === 'meta' ? (platform === 'darwin' ? 'cmd' : 'win') : v; };
  const last = parts.pop();
  const mods = parts.map(p => { const m = mod(p); if (!m) throw new Error(`Unknown modifier key "${p}".`); return m; });
  if (mod(last) && !parts.length) return { key: mod(last), mods: [] }; // a lone modifier, e.g. "super"
  const low = last.toLowerCase();
  const key = KEY_ALIASES[low] || (/^f([1-9]|1[0-9]|2[0-4])$/.test(low) ? low : last.length === 1 ? low : null);
  if (!key) throw new Error(`Unknown key "${last}".`);
  // Upper-case single letters ("A") mean shift+a.
  if (last.length === 1 && last !== low && !mods.includes('shift')) mods.push('shift');
  return { key, mods };
}

// OpenAI computer_call action → [name, input] in toolset names.
export function fromOpenAI(a) {
  const at = a.x != null ? { coordinate: [a.x, a.y] } : {};
  const mods = a.keys?.length ? { text: a.keys.join('+') } : {};
  switch (a.type) {
    case 'click': return [{ right: 'right_click', wheel: 'middle_click', middle: 'middle_click' }[a.button] || 'left_click', { ...at, ...mods }];
    case 'double_click': return ['double_click', { ...at, ...mods }];
    case 'move': return ['mouse_move', at];
    case 'drag': { const p = a.path || []; return ['left_click_drag', { start_coordinate: [p[0].x, p[0].y], coordinate: [p[p.length - 1].x, p[p.length - 1].y] }]; }
    case 'scroll': {
      const dx = a.scroll_x || 0, dy = a.scroll_y || 0, v = Math.abs(dy) >= Math.abs(dx);
      return ['scroll', { ...at, scroll_direction: v ? (dy < 0 ? 'up' : 'down') : (dx < 0 ? 'left' : 'right'), scroll_amount: Math.max(1, Math.round(Math.abs(v ? dy : dx) / 100)) }];
    }
    case 'type': return ['type', { text: a.text || '' }];
    case 'keypress': return ['key', { text: (a.keys || []).join('+') }];
    case 'wait': return ['wait', { duration: 1 }];
    case 'screenshot': return ['screenshot', {}];
    default: throw new Error(`Unknown action "${a.type}".`);
  }
}

const READ_ONLY = new Set(['screenshot', 'zoom', 'cursor_position', 'wait']);
const at = i => (i.coordinate ? ` at ${i.coordinate[0]}, ${i.coordinate[1]}` : '');
export function describe(name, i = {}) {
  const mods = i.text && name !== 'type' && name !== 'key' && name !== 'hold_key' ? ` holding ${i.text}` : '';
  switch (name) {
    case 'left_click': return `Click${at(i)}${mods}`;
    case 'right_click': return `Right-click${at(i)}${mods}`;
    case 'middle_click': return `Middle-click${at(i)}${mods}`;
    case 'double_click': return `Double-click${at(i)}${mods}`;
    case 'triple_click': return `Triple-click${at(i)}${mods}`;
    case 'left_click_drag': return `Drag from ${i.start_coordinate} to ${i.coordinate}`;
    case 'mouse_move': return `Move the mouse${at(i)}`;
    case 'left_mouse_down': return 'Press the mouse button';
    case 'left_mouse_up': return 'Release the mouse button';
    case 'scroll': return `Scroll ${i.scroll_direction} ${i.scroll_amount || 1}×${at(i)}`;
    case 'type': return `Type “${String(i.text || '').slice(0, 200)}”`;
    case 'key': return `Press ${i.text}${i.repeat > 1 ? ` ${i.repeat}×` : ''}`;
    case 'hold_key': return `Hold ${i.text} for ${i.duration}s`;
    case 'screenshot': return 'Take a screenshot';
    case 'zoom': return `Zoom into ${i.region}`;
    case 'cursor_position': return 'Read the mouse position';
    case 'wait': return `Wait ${i.duration}s`;
    default: return name;
  }
}

// io: { size() → {width, height} in input coordinates, capture(w, h, crop?) → Promise<{data, width, height}> (crop = fractions 0..1),
//       nut (libnut functions), approve(text) → Promise<'allow'|'all'|'stop'> }
export function createComputer(io) {
  let stopped = false, allowAll = false;
  const sleep = async s => { for (let t = 0; t < s * 1000 && !stopped; t += 100) await new Promise(r => setTimeout(r, 100)); };
  const shotSize = () => { const s = io.size(); return { ...fitSize(s.width, s.height), screen: s }; };
  const toScreen = c => {
    const { width, height, screen } = shotSize();
    if (!Array.isArray(c) || c.length !== 2 || !c.every(Number.isFinite)) throw new Error('coordinate must be [x, y].');
    const [x, y] = c;
    if (x < 0 || y < 0 || x >= width || y >= height) throw new Error(`[${x}, ${y}] is outside the ${width}×${height} screenshot.`);
    return [Math.round(x * screen.width / width), Math.round(y * screen.height / height)];
  };
  const withMods = (text, fn) => {
    const mods = text ? parseKeys(`${text}+a`).mods : [];
    mods.forEach(m => io.nut.keyToggle(m, 'down'));
    try { fn(); } finally { mods.reverse().forEach(m => io.nut.keyToggle(m, 'up')); }
  };
  const move = c => { if (c) io.nut.moveMouse(...toScreen(c)); };
  const click = (button, n) => i => { move(i.coordinate); withMods(i.text, () => { for (let k = 0; k < n; k++) io.nut.mouseClick(button, false); }); };

  const ACTIONS = {
    left_click: click('left', 1), right_click: click('right', 1), middle_click: click('middle', 1),
    double_click: i => { move(i.coordinate); withMods(i.text, () => io.nut.mouseClick('left', true)); },
    triple_click: click('left', 3),
    left_click_drag: i => { move(i.start_coordinate); withMods(i.text, () => { io.nut.mouseToggle('down', 'left'); io.nut.dragMouse(...toScreen(i.coordinate)); io.nut.mouseToggle('up', 'left'); }); },
    mouse_move: i => move(i.coordinate),
    left_mouse_down: () => io.nut.mouseToggle('down', 'left'),
    left_mouse_up: () => io.nut.mouseToggle('up', 'left'),
    scroll: i => {
      move(i.coordinate);
      const n = Math.min(Math.max(1, Math.round(i.scroll_amount || 3)), 50);
      const d = { up: [0, n], down: [0, -n], left: [-n, 0], right: [n, 0] }[i.scroll_direction];
      if (!d) throw new Error('scroll_direction must be up, down, left or right.');
      withMods(i.text, () => io.nut.scrollMouse(...d));
    },
    type: i => io.nut.typeString(String(i.text ?? '')),
    key: i => { const { key, mods } = parseKeys(i.text); for (let k = 0; k < Math.min(Math.max(1, i.repeat || 1), 100); k++) io.nut.keyTap(key, mods); },
    hold_key: async i => { const { key, mods } = parseKeys(i.text); io.nut.keyToggle(key, 'down', mods); try { await sleep(Math.min(i.duration || 1, 300)); } finally { io.nut.keyToggle(key, 'up', mods); } },
    wait: i => sleep(Math.min(i.duration || 1, 300)),
    cursor_position: () => { const p = io.nut.getMousePos(), { width, screen } = shotSize(), k = width / screen.width; return { text: `X=${Math.round(p.x * k)}, Y=${Math.round(p.y * k)}` }; },
    screenshot: async () => { const { width, height } = shotSize(); return { image: await io.capture(width, height) }; },
    zoom: async i => {
      const { width, height } = shotSize(), r = i.region;
      if (!Array.isArray(r) || r.length !== 4 || !r.every(Number.isFinite) || r[2] <= r[0] || r[3] <= r[1]) throw new Error('region must be [x0, y0, x1, y1] with x1 > x0 and y1 > y0.');
      const crop = { x: r[0] / width, y: r[1] / height, width: (r[2] - r[0]) / width, height: (r[3] - r[1]) / height };
      if (crop.x < 0 || crop.y < 0 || crop.x + crop.width > 1.0001 || crop.y + crop.height > 1.0001) throw new Error('region is outside the screenshot.');
      const fit = Math.min(width / (r[2] - r[0]), height / (r[3] - r[1]));
      return { image: await io.capture(Math.round((r[2] - r[0]) * fit), Math.round((r[3] - r[1]) * fit), crop) };
    },
  };

  return {
    // mode "auto" runs without asking; anything else asks before each action that changes something.
    async act(name, input = {}, mode = 'ask') {
      if (stopped) throw new Error('Stopped by the user. Do not try again.');
      const fn = ACTIONS[name];
      if (!fn) throw new Error(`Unknown computer action "${name}".`);
      ['coordinate', 'start_coordinate'].forEach(k => input[k] && toScreen(input[k])); // reject bad positions before asking you
      if (!READ_ONLY.has(name) && mode !== 'auto' && !allowAll) {
        const a = await io.approve(describe(name, input));
        if (a === 'stop') { stopped = true; throw new Error('Stopped by the user. Do not try again.'); }
        if (a === 'all') allowAll = true;
      }
      return (await fn(input)) || { text: 'OK' };
    },
    stop() { stopped = true; },
    get stopped() { return stopped; },
    reset() { stopped = false; allowAll = false; },
  };
}
