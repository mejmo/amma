// Reads and writes AmmA mind maps: the same JSON files the desktop app uses.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const STATUSES = ['todo', 'doing', 'done', 'blocked'];
export const PRIORITIES = ['none', 'low', 'med', 'high'];

/** Electron's userData folder for productName "AmmA", unless AMMA_DATA_DIR overrides it. */
export function mapsDir() {
  if (process.env.AMMA_DATA_DIR) return path.join(process.env.AMMA_DATA_DIR, 'maps');
  const home = os.homedir();
  const base = process.platform === 'win32' ? (process.env.APPDATA || path.join(home, 'AppData', 'Roaming'))
    : process.platform === 'darwin' ? path.join(home, 'Library', 'Application Support')
      : (process.env.XDG_CONFIG_HOME || path.join(home, '.config'));
  return path.join(base, 'AmmA', 'maps');
}

export const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-5);

export function makeNode(parent, text, extra = {}) {
  return { id: uid(), parent, text, children: [], status: 'todo', priority: 'none', due: '', notes: '', color: '', collapsed: false, side: '', ox: 0, oy: 0, kind: 'task', ...extra };
}

export function newMap(name) {
  const root = makeNode(null, name);
  const now = Date.now();
  return { id: uid(), name, root: root.id, nodes: { [root.id]: root }, createdAt: now, updatedAt: now };
}

function isMap(m) { return m && typeof m === 'object' && m.nodes && typeof m.nodes === 'object' && m.nodes[m.root]; }

export async function listMaps() {
  const dir = mapsDir();
  await fs.mkdir(dir, { recursive: true });
  const out = [];
  for (const f of await fs.readdir(dir)) {
    if (!f.endsWith('.json')) continue;
    try { const m = JSON.parse(await fs.readFile(path.join(dir, f), 'utf8')); if (isMap(m)) out.push(m); } catch { /* skip corrupt */ }
  }
  return out.sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0));
}

/** Find a map by id, exact name, or unique partial name (case-insensitive). */
export async function findMap(ref) {
  const maps = await listMaps();
  if (!maps.length) throw new Error('There are no mind maps yet. Use create_map first.');
  const q = String(ref || '').trim().toLowerCase();
  if (!q) {
    if (maps.length === 1) return maps[0];
    throw new Error(`Several maps exist; say which one: ${maps.map((m) => `"${m.name}"`).join(', ')}`);
  }
  const byId = maps.find((m) => m.id.toLowerCase() === q);
  if (byId) return byId;
  const exact = maps.filter((m) => (m.name || '').toLowerCase() === q);
  if (exact.length === 1) return exact[0];
  const partial = maps.filter((m) => (m.name || '').toLowerCase().includes(q));
  if (partial.length === 1) return partial[0];
  if (partial.length > 1) throw new Error(`"${ref}" matches several maps: ${partial.map((m) => `"${m.name}" (${m.id})`).join(', ')}`);
  throw new Error(`No map matches "${ref}". Maps: ${maps.map((m) => `"${m.name}"`).join(', ')}`);
}

/** Find a node by id, or by unique text match (case-insensitive). */
export function findNode(m, ref) {
  if (!ref) return m.nodes[m.root];
  if (m.nodes[ref]) return m.nodes[ref];
  const q = String(ref).trim().toLowerCase();
  const all = Object.values(m.nodes);
  const exact = all.filter((n) => n.text.toLowerCase() === q);
  if (exact.length === 1) return exact[0];
  const partial = all.filter((n) => n.text.toLowerCase().includes(q));
  if (partial.length === 1) return partial[0];
  const hits = exact.length ? exact : partial;
  if (hits.length > 1) throw new Error(`"${ref}" matches several nodes: ${hits.map((n) => `"${n.text}" (${n.id})`).join(', ')}. Use the node id.`);
  throw new Error(`No node "${ref}" in map "${m.name}".`);
}

const writeChains = new Map();
export function saveMap(m) {
  m.name = m.nodes[m.root].text || 'Untitled';
  m.updatedAt = Date.now();
  const file = path.join(mapsDir(), `${m.id}.json`);
  const prev = writeChains.get(m.id) || Promise.resolve();
  const next = prev.catch(() => {}).then(async () => {
    await fs.mkdir(mapsDir(), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(m, null, 1), 'utf8');
    await fs.rename(tmp, file);
  });
  writeChains.set(m.id, next);
  return next;
}

export async function deleteMapFile(id) { await fs.rm(path.join(mapsDir(), `${id}.json`), { force: true }); }

/* ── model helpers (mirror src/app.js) ─────────────── */
export function countDesc(m, id) { return m.nodes[id].children.reduce((a, c) => a + 1 + countDesc(m, c), 0); }

export function pickSide(m) {
  let r = 0, l = 0;
  for (const c of m.nodes[m.root].children) { const w = 1 + countDesc(m, c); if (m.nodes[c].side === 'left') l += w; else r += w; }
  return l < r ? 'left' : 'right';
}

export function addChild(m, parentId, text, fields = {}, index) {
  const n = makeNode(parentId, text, fields);
  m.nodes[n.id] = n;
  const kids = m.nodes[parentId].children;
  if (index == null || index < 0 || index > kids.length) kids.push(n.id); else kids.splice(index, 0, n.id);
  n.side = parentId === m.root ? pickSide(m) : '';
  m.nodes[parentId].collapsed = false;
  return n;
}

export function isAncestor(m, a, b) { let n = m.nodes[b]; while (n) { if (n.id === a) return true; n = n.parent ? m.nodes[n.parent] : null; } return false; }

export function removeNode(m, id) {
  const n = m.nodes[id];
  const p = m.nodes[n.parent];
  p.children = p.children.filter((c) => c !== id);
  (function del(x) { m.nodes[x].children.forEach(del); delete m.nodes[x]; })(id);
}

export const taskKids = (m, id) => m.nodes[id].children.filter((c) => m.nodes[c].kind !== 'note');
export function progressOf(m, id) {
  const n = m.nodes[id];
  if (n.status === 'done' && n.kind !== 'note') return 1;
  const kids = taskKids(m, id);
  if (!kids.length) return n.status === 'doing' && n.kind !== 'note' ? 0.5 : 0;
  return kids.reduce((a, c) => a + progressOf(m, c), 0) / kids.length;
}

export function dueInfo(due) {
  const d = new Date(`${due}T00:00:00`);
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const days = Math.round((d - t) / 86400000);
  const label = days === 0 ? 'today' : days === 1 ? 'tomorrow' : days < 0 ? `${-days}d overdue` : `in ${days}d`;
  return { days, label };
}

export function stats(m, from = m.root) {
  const s = { total: 0, done: 0, doing: 0, blocked: 0, overdue: 0, notes: 0 };
  (function walk(id) {
    const n = m.nodes[id];
    if (id !== from && n.kind === 'note') { s.notes += 1 + countDesc(m, id); return; }
    if (id !== from && !taskKids(m, id).length) {
      s.total++;
      if (n.status === 'done') s.done++;
      if (n.status === 'doing') s.doing++;
      if (n.status === 'blocked') s.blocked++;
    }
    if (n.due && n.status !== 'done' && dueInfo(n.due).days < 0) s.overdue++;
    n.children.forEach(walk);
  })(from);
  return s;
}

export function pathOf(m, id) {
  const out = []; let n = m.nodes[id];
  while (n.parent) { n = m.nodes[n.parent]; out.unshift(n.text); }
  return out;
}
