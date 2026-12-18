'use strict';
const { app, BrowserWindow, ipcMain, dialog, Menu, safeStorage } = require('electron');
const path = require('path');
const fs = require('fs/promises');
const fsSync = require('fs');
const ai = require('./ai');

const mapsDir = () => path.join(app.getPath('userData'), 'maps');
const safeId = (id) => typeof id === 'string' && /^[a-z0-9]{4,40}$/i.test(id);
const safeName = (s) => String(s || 'mind-map').replace(/[\\/:*?"<>|]+/g, '-').trim().slice(0, 80) || 'mind-map';

let win = null;
let flushed = false;

function createWindow() {
  win = new BrowserWindow({
    width: 1480,
    height: 920,
    minWidth: 960,
    minHeight: 620,
    show: false,
    backgroundColor: '#070913',
    title: 'AmmA',
    titleBarStyle: 'hidden',
    titleBarOverlay: process.platform === 'darwin' ? undefined : { color: '#0b0e1a', symbolColor: '#aeb3cf', height: 52 },
    trafficLightPosition: { x: 18, y: 18 },
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });

  // The window only ever shows the bundled UI: no navigation, no new windows.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());

  win.once('ready-to-show', () => win.show());
  win.loadFile(path.join(__dirname, 'src', 'index.html'));

  // Give the renderer a chance to flush pending saves before closing.
  win.on('close', (e) => {
    if (flushed) return;
    e.preventDefault();
    win.webContents.send('app:flush');
    setTimeout(() => { flushed = true; if (win && !win.isDestroyed()) win.close(); }, 1500);
  });
  win.on('closed', () => { win = null; });
}

// Serialise writes per map so concurrent saves never interleave.
const writeChains = new Map();
const lastWritten = new Map(); // id -> JSON we wrote, so the watcher can ignore our own saves
function writeMap(m) {
  const file = path.join(mapsDir(), `${m.id}.json`);
  const prev = writeChains.get(m.id) || Promise.resolve();
  const next = prev.catch(() => {}).then(async () => {
    await fs.mkdir(mapsDir(), { recursive: true });
    const tmp = `${file}.tmp`;
    const json = JSON.stringify(m, null, 1);
    lastWritten.set(m.id, json);
    await fs.writeFile(tmp, json, 'utf8');
    await fs.rename(tmp, file);
  });
  writeChains.set(m.id, next);
  return next;
}

ipcMain.handle('maps:list', async () => {
  await fs.mkdir(mapsDir(), { recursive: true });
  const files = (await fs.readdir(mapsDir())).filter((f) => f.endsWith('.json'));
  const out = [];
  for (const f of files) {
    try { out.push(JSON.parse(await fs.readFile(path.join(mapsDir(), f), 'utf8'))); } catch { /* skip corrupt file */ }
  }
  return out;
});

ipcMain.handle('maps:save', async (_e, m) => {
  if (!m || !safeId(m.id)) throw new Error('Invalid map');
  await writeMap(m);
  return true;
});

ipcMain.handle('maps:delete', async (_e, id) => {
  if (!safeId(id)) throw new Error('Invalid id');
  lastWritten.set(id, null);
  await fs.rm(path.join(mapsDir(), `${id}.json`), { force: true });
  return true;
});

ipcMain.handle('maps:export-json', async (_e, m) => {
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Export mind map',
    defaultPath: `${safeName(m && m.name)}.amma.json`,
    filters: [{ name: 'AmmA mind map', extensions: ['json'] }],
  });
  if (canceled || !filePath) return false;
  await fs.writeFile(filePath, JSON.stringify(m, null, 2), 'utf8');
  return true;
});

ipcMain.handle('maps:import-json', async () => {
  const { canceled, filePaths } = await dialog.showOpenDialog(win, {
    title: 'Import mind map',
    properties: ['openFile'],
    filters: [{ name: 'AmmA mind map', extensions: ['json'] }],
  });
  if (canceled || !filePaths.length) return null;
  try { return JSON.parse(await fs.readFile(filePaths[0], 'utf8')); } catch { return { error: 'Not a valid JSON file' }; }
});

ipcMain.handle('export:png', async (_e, rect, name) => {
  const r = {
    x: Math.max(0, Math.round(rect.x)), y: Math.max(0, Math.round(rect.y)),
    width: Math.round(rect.width), height: Math.round(rect.height),
  };
  const img = await win.webContents.capturePage(r);
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    title: 'Export as image',
    defaultPath: `${safeName(name)}.png`,
    filters: [{ name: 'PNG image', extensions: ['png'] }],
  });
  if (canceled || !filePath) return false;
  await fs.writeFile(filePath, img.toPNG());
  return true;
});

/* ── AI filing ─────────────────────────────────────── */
// The API key is encrypted with the OS keychain (safeStorage) and never leaves the main process.
const settingsFile = () => path.join(app.getPath('userData'), 'settings.json');
async function readSettings() { try { return JSON.parse(await fs.readFile(settingsFile(), 'utf8')); } catch { return {}; } }
async function writeSettings(s) { await fs.mkdir(app.getPath('userData'), { recursive: true }); await fs.writeFile(settingsFile(), JSON.stringify(s, null, 1), 'utf8'); }
async function storedKey() {
  const s = await readSettings();
  if (!s.apiKeyEnc) return '';
  try { return (await safeStorage.decryptStringAsync(Buffer.from(s.apiKeyEnc, 'base64'))).result || ''; } catch { return ''; }
}

ipcMain.handle('ai:status', async () => ({
  source: (await storedKey()) ? 'stored' : process.env.ANTHROPIC_API_KEY ? 'env' : 'default',
  model: ai.MODEL,
  canEncrypt: await safeStorage.isAsyncEncryptionAvailable(),
}));

ipcMain.handle('ai:set-key', async (_e, key) => {
  key = String(key || '').trim();
  if (!/^sk-ant-[\w-]{10,}$/.test(key)) return { ok: false, error: 'That does not look like an Anthropic API key (it starts with sk-ant-).' };
  if (!(await safeStorage.isAsyncEncryptionAvailable())) return { ok: false, error: 'Secure storage is not available on this system, so the key cannot be saved.' };
  const s = await readSettings();
  s.apiKeyEnc = (await safeStorage.encryptStringAsync(key)).toString('base64');
  await writeSettings(s);
  return { ok: true };
});

ipcMain.handle('ai:clear-key', async () => {
  const s = await readSettings();
  delete s.apiKeyEnc;
  await writeSettings(s);
  return { ok: true };
});

ipcMain.handle('ai:file', async (_e, payload) => {
  try {
    const text = String(payload && payload.text || '').trim();
    if (!text) return { ok: false, error: 'Nothing to file.' };
    const placement = await ai.fileItem({ text, maps: payload.maps || [], apiKey: await storedKey() });
    return { ok: true, placement };
  } catch (e) {
    return { ok: false, error: e.message || String(e) };
  }
});

ipcMain.on('app:flushed', () => {
  flushed = true;
  if (win && !win.isDestroyed()) win.close();
});

// Watch the maps folder so edits from other tools (e.g. the AmmA MCP server) show up live.
const watchTimers = new Map();
function watchMaps() {
  fsSync.mkdirSync(mapsDir(), { recursive: true });
  fsSync.watch(mapsDir(), (_event, filename) => {
    const m = /^([a-z0-9]+)\.json$/i.exec(filename || '');
    if (!m) return;
    const id = m[1];
    clearTimeout(watchTimers.get(id));
    watchTimers.set(id, setTimeout(async () => {
      let json = null;
      try { json = await fs.readFile(path.join(mapsDir(), `${id}.json`), 'utf8'); } catch { /* deleted */ }
      if (json === lastWritten.get(id) || (json === null && lastWritten.get(id) === null)) return;
      lastWritten.set(id, json);
      let map = null;
      if (json !== null) { try { map = JSON.parse(json); } catch { return; } }
      if (win && !win.isDestroyed()) win.webContents.send('maps:external', { id, map });
    }, 120));
  });
}

app.whenReady().then(() => {
  watchMaps();
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null);
  createWindow();
  app.on('activate', () => { if (!BrowserWindow.getAllWindows().length) { flushed = false; createWindow(); } });
});

app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
