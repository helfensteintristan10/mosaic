// Computer control for the desktop app: real screenshots (desktopCapturer), real mouse and keyboard (libnut),
// and a small always-on-top bar that shows what the AI is doing, asks before each action, and has Stop.
// While the AI works, Mosaic's own window is minimized so the AI sees (and clicks) your desktop, not Mosaic.
import { BrowserWindow, desktopCapturer, globalShortcut, screen, systemPreferences } from 'electron';
import { createRequire } from 'node:module';
import { createComputer } from '../computer.mjs';

const STOP_KEY = 'CommandOrControl+Shift+X';
const BAR_W = 560, BAR_H = 64;
let nut = null; // loaded on first use, so a missing native module only breaks this feature

// The bar's buttons navigate to cu:allow / cu:all / cu:stop; main catches that and never lets the page leave.
const BAR_HTML = `<!doctype html><meta charset="utf-8"><style>
body{margin:0;font:13px system-ui,sans-serif;color:#eef;background:#1b1f2a;border:2px solid #f5a524;border-radius:10px;height:${BAR_H - 4}px;display:flex;align-items:center;gap:8px;padding:0 10px;box-sizing:border-box;overflow:hidden;user-select:none}
#t{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}b{color:#f5a524}
a{color:#111;background:#ddd;border-radius:6px;padding:5px 9px;text-decoration:none;font-weight:600}a.go{background:#5ec27a}a.stop{background:#f25f5c;color:#fff}
[hidden]{display:none}</style>
<div id="t"></div><a id="allow" class="go" href="cu:allow" hidden>Allow</a><a id="all" href="cu:all" hidden>Allow all</a><a class="stop" href="cu:stop">Stop</a>
<script>function show(text, asking){document.getElementById('t').innerHTML='';const b=document.createElement('b');b.textContent=asking?'Allow? ':'🖥 AI is using your computer · ';const s=document.createElement('span');s.textContent=text;document.getElementById('t').append(b,s);allow.hidden=all.hidden=!asking;}</script>`;

export function createControl(getMainWindow) {
  let bar = null, barReady = null, waiting = null, idle = null;

  // Waits for the bar's page: a question sent before it loaded would never appear, and the AI would wait forever.
  const show = (text, asking) => barReady?.then(() => bar?.webContents.executeJavaScript(`show(${JSON.stringify(text)}, ${asking})`)).catch(() => {});
  function begin() {
    if (bar) return;
    const d = screen.getPrimaryDisplay().workArea;
    bar = new BrowserWindow({
      width: BAR_W, height: BAR_H, x: Math.round(d.x + (d.width - BAR_W) / 2), y: d.y + 8, frame: false, resizable: false,
      alwaysOnTop: true, focusable: false, skipTaskbar: true, show: false, backgroundColor: '#1b1f2a',
      ...(process.platform === 'darwin' ? { type: 'panel' } : {}), // a panel doesn't take focus away from the app the AI is using
      webPreferences: { sandbox: true, contextIsolation: true, javascript: true },
    });
    bar.setAlwaysOnTop(true, 'screen-saver');
    bar.setContentProtection(true); // keeps the bar out of screenshots (Windows and macOS)
    bar.webContents.on('will-navigate', (e, url) => { e.preventDefault(); answer(url.slice(3)); });
    barReady = bar.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(BAR_HTML)).then(() => bar?.showInactive());
    show('Starting…', false);
    globalShortcut.register(STOP_KEY, () => answer('stop'));
    getMainWindow()?.minimize();
  }
  function end() {
    clearTimeout(idle);
    answer('stop'); // a question still open ends as Stop
    computer.reset();
    if (!bar) return;
    globalShortcut.unregister(STOP_KEY);
    bar.destroy(); bar = barReady = null;
    const w = getMainWindow(); if (w) { w.restore(); w.show(); }
  }
  function answer(a) {
    if (a === 'stop') computer.stop();
    if (waiting) { const w = waiting; waiting = null; w(a); }
    if (a === 'stop' && bar) show('Stopped. Waiting for the AI to finish…', false);
  }

  const computer = createComputer({
    size: () => nut.getScreenSize(),
    async capture(width, height, crop) {
      const d = screen.getPrimaryDisplay();
      const full = { width: Math.round(d.size.width * d.scaleFactor), height: Math.round(d.size.height * d.scaleFactor) };
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: crop ? full : { width, height } });
      const src = sources.find(s => s.display_id === String(d.id)) || sources[0];
      if (!src || src.thumbnail.isEmpty()) throw new Error('Could not take a screenshot. On a Mac, allow Mosaic in System Settings → Privacy & Security → Screen Recording, then restart Mosaic.');
      let img = src.thumbnail;
      if (crop) {
        const s = img.getSize();
        img = img.crop({ x: Math.round(crop.x * s.width), y: Math.round(crop.y * s.height), width: Math.max(1, Math.round(crop.width * s.width)), height: Math.max(1, Math.round(crop.height * s.height)) });
      }
      img = img.resize({ width, height, quality: 'good' });
      const s = img.getSize();
      return { data: img.toJPEG(80).toString('base64'), width: s.width, height: s.height };
    },
    get nut() { return nut; },
    approve(text) {
      show(text, true);
      return new Promise(r => { waiting = a => { show('Working…', false); r(a); }; });
    },
  });

  return {
    async act(name, input, mode) {
      if (process.platform === 'darwin' && !systemPreferences.isTrustedAccessibilityClient(true))
        throw new Error('Mosaic may not control the mouse and keyboard yet. Allow it in System Settings → Privacy & Security → Accessibility, then try again.');
      if (!nut) nut = createRequire(import.meta.url)(`@nut-tree-fork/libnut-${process.platform}`);
      begin();
      clearTimeout(idle);
      idle = setTimeout(end, 120_000); // ends by itself if the AI goes quiet (e.g. the chat was stopped)
      if (!waiting) show(name === 'screenshot' || name === 'zoom' ? 'Looking at the screen' : 'Working…', false);
      try { return await computer.act(name, input, mode); } finally { if (bar && !computer.stopped) show('Thinking…', false); }
    },
    end,
  };
}
