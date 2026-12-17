// Mosaic desktop app: runs the bridge inside the app and opens Mosaic in a window,
// so chats can use the Claude Code, Codex and Gemini CLI accounts signed in on this computer.
import { app, BrowserWindow, shell, dialog, session } from 'electron';
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, dirname, delimiter } from 'node:path';
import { fileURLToPath } from 'node:url';
import { startBridge } from '../bridge.mjs';
import { createControl } from './control.mjs';
import updaterPkg from 'electron-updater';
const { autoUpdater } = updaterPkg;

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = 43170; // fixed: the page's saved data is tied to its address, so it must not change between runs
const ORIGIN = `http://127.0.0.1:${PORT}`;

// Apps started from the Dock or Start menu don't get the terminal's PATH, so `claude` etc. would be "not installed".
function fixPath() {
  const extra = [join(homedir(), '.local/bin'), join(homedir(), '.npm-global/bin'), '/opt/homebrew/bin', '/usr/local/bin'];
  if (process.platform === 'win32') extra.splice(0, extra.length, join(process.env.APPDATA || '', 'npm'));
  else {
    try {
      const out = execFileSync(process.env.SHELL || '/bin/zsh', ['-ilc', 'printf "__P__%s__P__" "$PATH"'], { encoding: 'utf8', timeout: 5000 });
      const m = out.match(/__P__(.*)__P__/);
      if (m) extra.unshift(m[1]);
    } catch {}
  }
  process.env.PATH = [...extra, process.env.PATH].join(delimiter);
}

// Updates from the GitHub releases. Windows and Linux (AppImage) download in the background and install
// on restart; a Mac only installs signed apps, so there Mosaic offers the download instead.
const RELEASES = 'https://github.com/helfensteintristan10/mosaic/releases/latest';
function createUpdater() {
  const canInstall = process.platform !== 'darwin' && (process.platform !== 'linux' || !!process.env.APPIMAGE);
  const st = { state: 'idle', current: app.getVersion(), version: null, percent: 0, error: null, canInstall, page: RELEASES };
  const check = () => { if (app.isPackaged || process.env.MOSAIC_UPDATE_TEST) autoUpdater.checkForUpdates().catch(e => Object.assign(st, { state: 'error', error: e.message })); };
  autoUpdater.autoDownload = canInstall;
  autoUpdater.autoInstallOnAppQuit = true;
  if (process.env.MOSAIC_UPDATE_TEST) autoUpdater.forceDevUpdateConfig = true; // tests: dev-app-update.yml points at a local server
  autoUpdater.on('checking-for-update', () => { if (st.state !== 'ready') st.state = 'checking'; });
  autoUpdater.on('update-not-available', () => { if (st.state !== 'ready') st.state = 'latest'; });
  autoUpdater.on('update-available', i => Object.assign(st, { state: canInstall ? 'downloading' : 'available', version: i.version, error: null }));
  autoUpdater.on('download-progress', p => { st.percent = Math.round(p.percent); });
  autoUpdater.on('update-downloaded', i => Object.assign(st, { state: 'ready', version: i.version, percent: 100 }));
  autoUpdater.on('error', e => Object.assign(st, { state: st.state === 'ready' ? 'ready' : 'error', error: String(e?.message || e).slice(0, 300) }));
  // No automatic checks here: the page asks (start + every 4 h) only if you allowed it in Settings → Privacy.
  return {
    status: () => ({ ...st }),
    check,
    install: () => { if (st.state === 'ready') setImmediate(() => autoUpdater.quitAndInstall()); },
  };
}

function bridgeKey() {
  const f = join(app.getPath('userData'), 'bridge-key');
  if (existsSync(f)) return readFileSync(f, 'utf8').trim();
  const k = randomBytes(24).toString('base64url');
  mkdirSync(dirname(f), { recursive: true });
  writeFileSync(f, k, { mode: 0o600 });
  return k;
}

function createWindow(key) {
  const win = new BrowserWindow({
    width: 1400, height: 900, minWidth: 700, minHeight: 500, title: 'Mosaic', backgroundColor: '#0f1115', autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, nodeIntegration: false },
  });
  // Links open in the normal browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(ORIGIN)) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url); } });
  win.loadURL(`${ORIGIN}/#bridge=${key}`);
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { const w = BrowserWindow.getAllWindows()[0]; if (w) { if (w.isMinimized()) w.restore(); w.focus(); } });
  app.whenReady().then(async () => {
    fixPath();
    const key = bridgeKey();
    try {
      const computer = createControl(() => BrowserWindow.getAllWindows().find(w => w.webContents.getURL().startsWith(ORIGIN)));
      await startBridge({ port: PORT, token: key, workdir: process.env.MOSAIC_WORKDIR || homedir(), staticDir: ROOT, computer, update: createUpdater(),
        // Delete all my data: everything the app's pages stored (Mosaic itself and websites in web cards).
        privacy: { wipe: () => session.defaultSession.clearStorageData() } });
    } catch (e) {
      dialog.showErrorBox('Mosaic could not start', `Port ${PORT} is in use by another program.\n\n${e.message}`);
      return app.quit();
    }
    createWindow(key);
    app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) createWindow(key); });
  });
  app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
}
