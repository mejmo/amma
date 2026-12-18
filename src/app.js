'use strict';
/* AmmA: mind maps for tracking projects. */

/* `api` is exposed on window by preload.js */
const $ = (s, r = document) => r.querySelector(s);
const uid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-5);
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

const PALETTE = ['#8b7bff', '#ff5c9a', '#22d3ee', '#34d399', '#fbbf24', '#fb7185', '#a78bfa', '#60a5fa', '#f97316', '#2dd4bf'];
const STATUS = {
  todo: { label: 'To do', color: '#94a3b8' },
  doing: { label: 'Doing', color: '#60a5fa' },
  done: { label: 'Done', color: '#34d399' },
  blocked: { label: 'Blocked', color: '#f87171' },
};
const PRIORITY = {
  none: { label: 'None', color: '#64748b' },
  low: { label: 'Low', color: '#60a5fa' },
  med: { label: 'Medium', color: '#fbbf24' },
  high: { label: 'High', color: '#f87171' },
};
const HGAP = 70, VGAP = 14, BRANCH_GAP = 26;

const ICONS = {
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  undo: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="m15 14 5-5-5-5"/><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"/>',
  fit: '<path d="M3 8V5a2 2 0 0 1 2-2h3M16 3h3a2 2 0 0 1 2 2v3M21 16v3a2 2 0 0 1-2 2h-3M8 21H5a2 2 0 0 1-2-2v-3"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  trash: '<path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14"/>',
  share: '<path d="M12 3v12M7 8l5-5 5 5M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5"/>',
  image: '<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>',
  file: '<path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6"/>',
  upload: '<path d="M12 15V3M7 8l5-5 5 5M5 21h14"/>',
  cal: '<rect x="3" y="4" width="18" height="18" rx="3"/><path d="M16 2v4M8 2v4M3 10h18"/>',
  note: '<path d="M4 6h16M4 12h16M4 18h10"/>',
  flag: '<path d="M5 22V4M5 4h12l-2 4 2 4H5"/>',
  close: '<path d="M18 6 6 18M6 6l12 12"/>',
  tidy: '<rect x="3" y="4" width="6" height="5" rx="1.5"/><rect x="15" y="3" width="6" height="4" rx="1.5"/><rect x="15" y="10" width="6" height="4" rx="1.5"/><rect x="15" y="17" width="6" height="4" rx="1.5"/><path d="M9 6.5h3v-1.5h3M12 6.5v12h3M12 12h3"/>',
  bulb: '<path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-4 10.5c.7.7 1 1.5 1 2.5h6c0-1 .3-1.8 1-2.5A6 6 0 0 0 12 3z"/>',
  spark: '<path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/><path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1"/>',
  enter: '<path d="M9 10l-5 5 5 5"/><path d="M20 4v7a4 4 0 0 1-4 4H4"/>',
  sub: '<path d="M6 3v12a3 3 0 0 0 3 3h11"/><path d="m16 14 4 4-4 4"/>',
};
const icon = (name, cls = '') => `<svg class="ico ${cls}" viewBox="0 0 24 24">${ICONS[name]}</svg>`;

/* ── state ─────────────────────────────────────────── */
const state = {
  maps: [],
  map: null,
  sel: null,
  editing: null, editFresh: false,
  view: { x: 0, y: 0, k: 1 },
  pos: {},        // target layout positions
  shown: {},      // positions currently on screen (mid-animation)
  undo: [], redo: [],
  search: '',
};
const els = {};    // node id -> element
const paths = {};  // node id -> svg path (link to parent)

const canvas = $('#canvas'), world = $('#world'), nodesLayer = $('#nodes'), linksLayer = $('#links');

/* ── model helpers ─────────────────────────────────── */
const M = () => state.map;
const N = (id) => state.map.nodes[id];

function makeNode(parent, text, extra = {}) {
  return { id: uid(), parent, text, children: [], status: 'todo', priority: 'none', due: '', notes: '', color: '', collapsed: false, side: '', ox: 0, oy: 0, kind: 'task', ...extra };
}
function newMap(name) {
  const root = makeNode(null, name);
  const now = Date.now();
  return { id: uid(), name, root: root.id, nodes: { [root.id]: root }, createdAt: now, updatedAt: now };
}
function countDesc(m, id) { return m.nodes[id].children.reduce((a, c) => a + 1 + countDesc(m, c), 0); }
function pickSide(m) {
  let r = 0, l = 0;
  for (const c of m.nodes[m.root].children) { const w = 1 + countDesc(m, c); if (m.nodes[c].side === 'left') l += w; else r += w; }
  return l < r ? 'left' : 'right';
}
function createChild(m, pid, text, extra = {}, index = -1) {
  const n = makeNode(pid, text, extra);
  m.nodes[n.id] = n;
  const kids = m.nodes[pid].children;
  if (index < 0 || index > kids.length) kids.push(n.id); else kids.splice(index, 0, n.id);
  if (pid === m.root && !n.side) n.side = pickSide(m);
  if (pid !== m.root) n.side = '';
  return n;
}
function removeNode(id) {
  const m = M(), n = N(id);
  const p = N(n.parent);
  p.children = p.children.filter((c) => c !== id);
  (function del(x) { m.nodes[x].children.forEach(del); delete m.nodes[x]; })(id);
}
function depth(id) { let d = 0, n = N(id); while (n.parent) { d++; n = N(n.parent); } return d; }
function isAncestor(a, b) { let n = N(b); while (n) { if (n.id === a) return true; n = n.parent ? N(n.parent) : null; } return false; }
function topAncestor(id) { let n = N(id); while (n.parent && n.parent !== M().root) n = N(n.parent); return n; }
function sideOf(id) { if (id === M().root) return 0; return topAncestor(id).side === 'left' ? -1 : 1; }
function branchColor(id) {
  const m = M();
  let n = N(id);
  while (n) {
    if (n.color) return n.color;
    if (n.parent === m.root) return PALETTE[m.nodes[m.root].children.indexOf(n.id) % PALETTE.length];
    n = n.parent ? N(n.parent) : null;
  }
  return '#8b7bff';
}
const taskKids = (m, id) => m.nodes[id].children.filter((c) => m.nodes[c].kind !== 'note');
function progressOf(m, id) {
  const n = m.nodes[id];
  if (n.status === 'done' && n.kind !== 'note') return 1;
  const kids = taskKids(m, id);
  if (!kids.length) return n.status === 'doing' && n.kind !== 'note' ? 0.5 : 0;
  return kids.reduce((a, c) => a + progressOf(m, c), 0) / kids.length;
}
function taskStats(m, from = m.root) {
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
function pathOf(id) {
  const out = []; let n = N(id);
  while (n.parent) { n = N(n.parent); out.unshift(n.text); }
  return out;
}

function dueInfo(due, status) {
  const d = new Date(`${due}T00:00:00`);
  const t = new Date(); t.setHours(0, 0, 0, 0);
  const days = Math.round((d - t) / 86400000);
  let label;
  if (days === 0) label = 'Today';
  else if (days === 1) label = 'Tomorrow';
  else if (days < 0) label = `${-days}d overdue`;
  else if (days < 7) label = `in ${days}d`;
  else label = d.toLocaleDateString(LOCALE, { month: 'short', day: 'numeric' });
  let cls = days < 0 ? 'overdue' : days <= 2 ? 'soon' : '';
  if (status === 'done') cls = '';
  return { days, label, cls };
}
/* Dates are stored as ISO (yyyy-mm-dd) but shown and typed in Slovak format: 31. 12. 2026. */
const LOCALE = 'sk-SK';
const DATE_FMT = new Intl.DateTimeFormat(LOCALE, { day: '2-digit', month: '2-digit', year: 'numeric' });
const DATE_PARTS = DATE_FMT.formatToParts(new Date(2026, 11, 31));
const DATE_ORDER = DATE_PARTS.map((p) => p.type).filter((t) => t === 'day' || t === 'month' || t === 'year');
const DATE_HINT = DATE_PARTS.map((p) => ({ day: 'dd', month: 'MM', year: 'yyyy' }[p.type] || p.value)).join('');
const pad2 = (v) => String(v).padStart(2, '0');
function fmtDate(iso) {
  if (!iso) return '';
  const [y, m, d] = iso.split('-').map(Number);
  return DATE_FMT.format(new Date(y, m - 1, d));
}
// Returns an ISO date, '' for an empty field, or null when the text is not a valid date.
function parseDate(str) {
  str = String(str || '').trim();
  if (!str) return '';
  const nums = str.match(/\d+/g) || [];
  const v = {};
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(str)) [v.year, v.month, v.day] = nums.map(Number);
  else if (nums.length === 3) DATE_ORDER.forEach((t, i) => { v[t] = Number(nums[i]); });
  else if (nums.length === 2) { // day and month only: this year
    DATE_ORDER.filter((t) => t !== 'year').forEach((t, i) => { v[t] = Number(nums[i]); });
    v.year = new Date().getFullYear();
  } else return null;
  if (v.year < 100) v.year += 2000;
  if (v.year < 1900 || v.year > 2999) return null;
  const d = new Date(v.year, v.month - 1, v.day);
  if (d.getFullYear() !== v.year || d.getMonth() !== v.month - 1 || d.getDate() !== v.day) return null;
  return `${v.year}-${pad2(v.month)}-${pad2(v.day)}`;
}
function isoInDays(n) { const d = new Date(); d.setDate(d.getDate() + n); return d.toISOString().slice(0, 10); }

function normalizeMap(m) {
  if (!m || typeof m !== 'object' || !m.nodes || typeof m.nodes !== 'object' || !m.nodes[m.root]) return null;
  // Ids end up in HTML attributes and file names, so only plain ids are accepted.
  const okId = (s) => typeof s === 'string' && /^[\w-]{1,64}$/.test(s);
  if ((m.id !== undefined && !okId(m.id)) || !Object.keys(m.nodes).every(okId)) return null;
  for (const [id, n] of Object.entries(m.nodes)) {
    if (!n || typeof n !== 'object') return null;
    n.id = id;
    n.text = typeof n.text === 'string' ? n.text : '';
    n.children = Array.isArray(n.children) ? n.children.filter((c) => m.nodes[c]) : [];
    if (!STATUS[n.status]) n.status = 'todo';
    if (!PRIORITY[n.priority]) n.priority = 'none';
    n.due = /^\d{4}-\d{2}-\d{2}$/.test(n.due || '') ? n.due : '';
    n.notes = typeof n.notes === 'string' ? n.notes : '';
    n.color = /^#[0-9a-f]{6}$/i.test(n.color || '') ? n.color : '';
    n.collapsed = !!n.collapsed;
    n.side = n.side === 'left' ? 'left' : n.side === 'right' ? 'right' : '';
    n.kind = n.kind === 'note' ? 'note' : 'task';
    n.ox = Number.isFinite(n.ox) ? n.ox : 0;
    n.oy = Number.isFinite(n.oy) ? n.oy : 0;
  }
  m.nodes[m.root].parent = null;
  m.nodes[m.root].ox = 0; m.nodes[m.root].oy = 0;
  m.name = m.nodes[m.root].text || 'Untitled';
  m.createdAt = m.createdAt || Date.now();
  m.updatedAt = m.updatedAt || Date.now();
  return m;
}

function seedMap() {
  const m = newMap('My Projects');
  const r = m.root;
  const web = createChild(m, r, 'Website Redesign', { status: 'doing', priority: 'high' });
  createChild(m, web.id, 'Competitor research', { status: 'done' });
  createChild(m, web.id, 'Wireframes', { status: 'done' });
  createChild(m, web.id, 'Visual design', { status: 'doing', due: isoInDays(2), priority: 'high', notes: 'Dark theme first, then light.' });
  createChild(m, web.id, 'Launch', { due: isoInDays(18) });

  const app = createChild(m, r, 'Mobile App');
  createChild(m, app.id, 'MVP scope', { status: 'done' });
  createChild(m, app.id, 'Auth flow', { status: 'blocked', notes: 'Waiting for API keys from the backend team.' });
  const push = createChild(m, app.id, 'Notifications', { due: isoInDays(9) });
  createChild(m, push.id, 'iOS', {});
  createChild(m, push.id, 'Android', {});

  const side = createChild(m, r, 'Side Hustle');
  createChild(m, side.id, 'Landing page', { status: 'doing', due: isoInDays(-1) });
  createChild(m, side.id, 'Pricing model', { priority: 'med' });

  const learn = createChild(m, r, 'Learning');
  createChild(m, learn.id, 'Rust book · ch. 8', { status: 'doing' });
  createChild(m, learn.id, 'Piano practice', { priority: 'low' });
  return m;
}

/* ── persistence & history ─────────────────────────── */
let saveTimer = null;
const dirty = new Set();
function touch() {
  const m = M();
  m.name = N(m.root).text || 'Untitled';
  m.updatedAt = Date.now();
  dirty.add(m.id);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(flushSaves, 350);
}
async function flushSaves() {
  clearTimeout(saveTimer);
  const ids = [...dirty]; dirty.clear();
  await Promise.all(ids.map((id) => {
    const m = state.maps.find((x) => x.id === id);
    return m ? api.saveMap(m).catch((e) => toast(`Save failed: ${e.message}`)) : null;
  }));
}
function snapshot() {
  state.undo.push(JSON.stringify(M()));
  if (state.undo.length > 200) state.undo.shift();
  state.redo.length = 0;
}
function mutate(fn) { snapshot(); fn(); touch(); render(); }
function restore(json) {
  const m = normalizeMap(JSON.parse(json));
  const i = state.maps.findIndex((x) => x.id === m.id);
  state.maps[i] = m; state.map = m;
  if (!m.nodes[state.sel]) state.sel = m.root;
  touch(); render();
}
function undo() { if (!state.undo.length) return; state.redo.push(JSON.stringify(M())); restore(state.undo.pop()); }
function redo() { if (!state.redo.length) return; state.undo.push(JSON.stringify(M())); restore(state.redo.pop()); }

/* ── rendering ─────────────────────────────────────── */
function render() {
  renderCanvas();
  renderSidebar();
  renderTopbar();
  renderInspector();
}

function visibleIds() {
  const out = [];
  (function walk(id) { out.push(id); const n = N(id); if (!n.collapsed || id === M().root) n.children.forEach(walk); })(M().root);
  return out;
}

function nodeHTML(id) {
  const m = M(), n = N(id), isRoot = id === m.root, d = depth(id);
  const kids = n.children.length;
  const isNote = n.kind === 'note';
  const hasTasks = taskKids(m, id).length > 0;
  const cls = [
    'node', `d${Math.min(d, 3)}`, isNote ? 'kind-note' : `st-${n.status}`,
    isRoot ? 'root' : '', kids ? 'has-kids' : '', n.collapsed && kids ? 'collapsed' : '',
    sideOf(id) < 0 ? 'side-l' : '', id === state.sel ? 'selected' : '',
  ].join(' ');
  let badges = '';
  if (!isRoot && !isNote) {
    if (n.priority !== 'none') badges += `<span class="badge prio-${n.priority}">${icon('flag')}${PRIORITY[n.priority].label}</span>`;
    if (n.due) { const di = dueInfo(n.due, n.status); badges += `<span class="badge ${di.cls}">${icon('cal')}${esc(di.label)}</span>`; }
    if (n.notes.trim()) badges += `<span class="badge note" title="Has notes">${icon('note')}</span>`;
  } else if (isNote && n.notes.trim()) badges += `<span class="badge note" title="${esc(n.notes.slice(0, 300))}">${icon('note')}</span>`;
  const pct = hasTasks ? Math.round(progressOf(m, id) * 100) : 0;
  return `<div class="${cls}" data-id="${id}" style="--c:${branchColor(id)};--sc:${STATUS[n.status].color}">
    ${isRoot ? '' : isNote ? `<span class="kind-ico" title="Knowledge">${icon('bulb', 'sm')}</span>` : `<button class="st-dot" data-done="${id}" title="${STATUS[n.status].label}: click to mark ${n.status === 'done' ? 'not done' : 'done'}"></button>`}
    <span class="node-text">${esc(n.text)}</span>
    ${isRoot && hasTasks ? `<span class="root-pct">${pct}%</span>` : ''}
    ${badges ? `<span class="badges">${badges}</span>` : ''}
    ${hasTasks && !isRoot ? `<div class="prog"><i style="width:${pct}%"></i></div>` : ''}
    ${isRoot
    ? `<button class="add-btn side-r" data-add="${id}" data-side="right" title="Add branch on the right (Tab)">+</button><button class="add-btn side-l" data-add="${id}" data-side="left" title="Add branch on the left">+</button>`
    : `<button class="add-btn" data-add="${id}" title="Add subtask (Tab)">+</button>`}
    ${kids && !isRoot ? `<button class="fold" data-fold="${id}" title="${n.collapsed ? 'Expand' : 'Collapse'}">${n.collapsed ? countDesc(m, id) : '–'}</button>` : ''}
  </div>`;
}

function renderCanvas() {
  if (!M()) return;
  const ids = visibleIds();
  nodesLayer.innerHTML = ids.map(nodeHTML).join('');
  for (const k in els) delete els[k];
  nodesLayer.querySelectorAll('.node').forEach((el) => { els[el.dataset.id] = el; });

  linksLayer.innerHTML = '';
  for (const k in paths) delete paths[k];
  const svgNS = 'http://www.w3.org/2000/svg';
  for (const id of ids) {
    if (id === M().root) continue;
    const p = document.createElementNS(svgNS, 'path');
    const d = depth(id);
    p.setAttribute('stroke', branchColor(id));
    p.setAttribute('stroke-width', d === 1 ? 3.4 : d === 2 ? 2.3 : 1.7);
    p.setAttribute('stroke-opacity', d === 1 ? 0.9 : 0.7);
    linksLayer.appendChild(p);
    paths[id] = p;
  }
  relayout(false);
  applySearch();
}

function computeLayout(size) {
  const m = M(), pos = {}, memo = {};
  const kidsOf = (id) => (m.nodes[id].collapsed ? [] : m.nodes[id].children);
  const gap = (id) => (id === m.root ? BRANCH_GAP : VGAP);
  const sh = (id) => {
    if (memo[id] != null) return memo[id];
    const k = kidsOf(id);
    let h = size[id].h;
    if (k.length) h = Math.max(h, k.reduce((a, c) => a + sh(c), 0) + VGAP * (k.length - 1));
    return (memo[id] = h);
  };
  const place = (id, edgeX, cy, dir) => {
    const s = size[id];
    pos[id] = { x: edgeX + (dir * s.w) / 2, y: cy, w: s.w, h: s.h };
    const k = kidsOf(id);
    if (!k.length) return;
    const total = k.reduce((a, c) => a + sh(c), 0) + VGAP * (k.length - 1);
    let y = cy - total / 2;
    for (const c of k) { const h = sh(c); place(c, edgeX + dir * (s.w + HGAP), y + h / 2, dir); y += h + VGAP; }
  };
  const root = m.nodes[m.root], rs = size[root.id];
  pos[root.id] = { x: 0, y: 0, w: rs.w, h: rs.h };
  for (const dir of [1, -1]) {
    const k = root.children.filter((c) => (m.nodes[c].side === 'left' ? -1 : 1) === dir);
    const total = k.reduce((a, c) => a + sh(c), 0) + gap(root.id) * Math.max(0, k.length - 1);
    let y = -total / 2;
    for (const c of k) { const h = sh(c); place(c, dir * (rs.w / 2 + HGAP * 1.3), y + h / 2, dir); y += h + gap(root.id); }
  }
  // Manual offsets: a moved node carries its whole subtree with it.
  (function offset(id, ax, ay) {
    const n = m.nodes[id];
    const x = ax + (n.ox || 0), y = ay + (n.oy || 0);
    if (pos[id]) { pos[id].x += x; pos[id].y += y; }
    if (id === m.root || !n.collapsed) n.children.forEach((c) => offset(c, x, y));
  })(m.root, 0, 0);
  return pos;
}
function subtreeIds(id) {
  const out = [];
  (function walk(x) { out.push(x); if (els[x] && !N(x).collapsed) N(x).children.forEach(walk); })(id);
  return out.filter((x) => state.pos[x]);
}
function hasManualPositions(m = M()) { return Object.values(m.nodes).some((n) => n.ox || n.oy); }
function tidyLayout() {
  if (!hasManualPositions()) { toast('Layout is already tidy'); return; }
  mutate(() => { for (const n of Object.values(M().nodes)) { n.ox = 0; n.oy = 0; } });
  toast('Layout tidied · Ctrl+Z to undo');
}

let animToken = 0;
function relayout(instant) {
  const size = {};
  for (const id in els) size[id] = { w: els[id].offsetWidth, h: els[id].offsetHeight };
  const target = computeLayout(size);
  state.pos = target;
  const start = {};
  for (const id in target) {
    if (state.shown[id]) start[id] = state.shown[id];
    else {
      // New node: grow out of its nearest shown ancestor.
      let a = N(id).parent;
      while (a && !state.shown[a]) a = N(a).parent;
      start[id] = a ? { ...state.shown[a], w: target[id].w, h: target[id].h } : target[id];
    }
  }
  const my = ++animToken;
  if (instant) { applyPositions(target); return; }
  const t0 = performance.now();
  const step = (now) => {
    if (my !== animToken) return;
    const t = Math.min(1, (now - t0) / 280);
    const e = 1 - Math.pow(1 - t, 3);
    const cur = {};
    for (const id in target) {
      const a = start[id], b = target[id];
      cur[id] = { x: a.x + (b.x - a.x) * e, y: a.y + (b.y - a.y) * e, w: b.w, h: b.h };
    }
    applyPositions(cur);
    if (t < 1) requestAnimationFrame(step);
  };
  step(t0);
}

function linkPath(p, c) {
  const dir = c.x >= p.x ? 1 : -1;
  const x1 = p.x + (dir * p.w) / 2 - dir * 2, y1 = p.y;
  const x2 = c.x - (dir * c.w) / 2, y2 = c.y;
  const mx = x1 + (x2 - x1) * 0.5;
  return `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}`;
}

function applyPositions(cur) {
  state.shown = cur;
  for (const id in cur) {
    const el = els[id]; if (!el) continue;
    const p = cur[id];
    el.style.transform = `translate(${p.x - p.w / 2}px, ${p.y - p.h / 2}px)`;
    const path = paths[id];
    if (path) { const pp = cur[N(id).parent]; if (pp) path.setAttribute('d', linkPath(pp, p)); }
  }
}

function ring(p, size = 30, stroke = 3.2, color = '#8b7bff') {
  const r = (size - stroke) / 2, c = 2 * Math.PI * r, h = size / 2;
  return `<svg class="ring" width="${size}" height="${size}" viewBox="0 0 ${size} ${size}">
    <circle cx="${h}" cy="${h}" r="${r}" fill="none" stroke="rgba(255,255,255,.09)" stroke-width="${stroke}"/>
    <circle cx="${h}" cy="${h}" r="${r}" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round"
      stroke-dasharray="${c * p} ${c}" opacity="${p > 0 ? 1 : 0}" transform="rotate(-90 ${h} ${h})" style="filter:drop-shadow(0 0 4px ${color})"/>
  </svg>`;
}

function timeAgo(ts) {
  const s = (Date.now() - ts) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

function renderSidebar() {
  const list = $('#mapList');
  $('#mapCount').textContent = state.maps.length;
  list.innerHTML = state.maps.map((m, i) => {
    const s = taskStats(m), p = progressOf(m, m.root);
    const color = PALETTE[i % PALETTE.length];
    return `<div class="map-item ${m === M() ? 'active' : ''}" data-map="${m.id}">
      ${ring(p, 32, 3.4, color)}
      <div class="map-meta">
        <div class="map-name">${esc(m.name)}</div>
        <div class="map-sub">${Math.round(p * 100)}% · ${s.done}/${s.total} done${s.notes ? ` · ${s.notes} notes` : ''} · ${timeAgo(m.updatedAt)}</div>
      </div>
      <button class="map-del" data-del="${m.id}" title="Delete map">${icon('trash', 'sm')}</button>
    </div>`;
  }).join('');

  const up = [];
  for (const n of Object.values(M().nodes)) if (n.due && n.status !== 'done' && n.kind !== 'note') up.push(n);
  up.sort((a, b) => a.due.localeCompare(b.due));
  $('#upcoming').innerHTML = up.length
    ? up.slice(0, 12).map((n) => {
      const di = dueInfo(n.due, n.status);
      return `<div class="up-item" data-goto="${n.id}" style="--c:${branchColor(n.id)}">
        <span class="up-bar"></span>
        <div class="up-text"><div class="up-title">${esc(n.text || 'Untitled')}</div><div class="up-path">${esc(pathOf(n.id).slice(1).join(' › ') || M().name)}</div></div>
        <span class="badge ${di.cls}">${esc(di.label)}</span>
      </div>`;
    }).join('')
    : '<div class="empty-note">No deadlines yet. Select a node and set a due date in the panel on the right.</div>';
}

function renderTopbar() {
  const m = M(), s = taskStats(m);
  $('#mapTitle').textContent = m.name;
  $('#mapStats').innerHTML = `
    <span class="pill-stat"><b>${Math.round(progressOf(m, m.root) * 100)}%</b> complete</span>
    <span class="pill-stat" style="--c:${STATUS.doing.color}"><i></i>${s.doing} doing</span>
    <span class="pill-stat" style="--c:${STATUS.done.color}"><i></i>${s.done}/${s.total} done</span>
    ${s.blocked ? `<span class="pill-stat" style="--c:${STATUS.blocked.color}"><i></i>${s.blocked} blocked</span>` : ''}
    ${s.overdue ? `<span class="pill-stat" style="--c:#f87171"><i></i>${s.overdue} overdue</span>` : ''}
    ${s.notes ? `<span class="pill-stat" style="--c:#fde68a"><i></i>${s.notes} notes</span>` : ''}`;
  $('#undoBtn').disabled = !state.undo.length;
  $('#redoBtn').disabled = !state.redo.length;
}

function renderInspector() {
  const box = $('#inspector');
  const id = state.sel;
  const open = !!(id && M().nodes[id]);
  canvas.classList.toggle('insp-open', open);
  if (!open) { box.classList.remove('open'); return; }
  const m = M(), n = N(id), isRoot = id === m.root, c = branchColor(id);
  box.style.setProperty('--c', c);
  const kids = n.children.length;
  const st = taskStats(m, id);
  const p = progressOf(m, id);
  const isNote = n.kind === 'note';
  const kicker = isRoot ? 'Project map' : depth(id) === 1 ? (isNote ? 'Topic' : 'Project') : esc(pathOf(id).slice(1).join(' › '));

  box.innerHTML = `
    <div class="insp-head">
      <div class="insp-kicker"><i></i>${kicker}</div>
      <button class="icon-btn" id="iClose" title="Close (Esc)">${icon('close', 'sm')}</button>
    </div>
    <textarea class="insp-title" id="iText" rows="1" spellcheck="false" placeholder="Untitled">${esc(n.text)}</textarea>
    ${isRoot ? '' : `
      <div class="insp-label">Type</div>
      <div class="seg two" id="iKind">
        <button data-v="task" class="${!isNote ? 'on' : ''}" style="--sc:#60a5fa">Task</button>
        <button data-v="note" class="${isNote ? 'on' : ''}" style="--sc:#fbbf24">${icon('bulb', 'sm')}Knowledge</button>
      </div>`}
    ${isRoot || isNote ? '' : `
      <div class="insp-label">Status</div>
      <div class="seg" id="iStatus">${Object.entries(STATUS).map(([k, v]) => `<button data-v="${k}" class="${n.status === k ? 'on' : ''}" style="--sc:${v.color}"><i></i>${v.label}</button>`).join('')}</div>
      <div class="insp-label">Priority</div>
      <div class="seg" id="iPrio">${Object.entries(PRIORITY).map(([k, v]) => `<button data-v="${k}" class="${n.priority === k ? 'on' : ''}" style="--sc:${v.color}">${v.label}</button>`).join('')}</div>
      <div class="insp-label">Due date</div>
      <div class="row due-row">
        <input type="text" class="field" id="iDue" value="${esc(fmtDate(n.due))}" placeholder="${esc(DATE_HINT)}" spellcheck="false" autocomplete="off" title="Type the date as ${esc(DATE_HINT)}, then press Enter">
        <button class="icon-btn" id="iDuePick" title="Pick from calendar">${icon('cal', 'sm')}</button>
        <input type="date" class="date-native" id="iDueNative" value="${n.due}" tabindex="-1" aria-hidden="true">${n.due ?`<button class="icon-btn" id="iDueClear" title="Clear date">${icon('close', 'sm')}</button>` : ''}</div>
    `}
    <div class="insp-label">${isRoot ? 'Accent' : 'Branch color'}</div>
    <div class="swatches" id="iColor">
      <button class="swatch auto ${!n.color ? 'on' : ''}" data-v="" style="--sw:#8b7bff" title="Automatic">A</button>
      ${PALETTE.map((col) => `<button class="swatch ${n.color === col ? 'on' : ''}" data-v="${col}" style="--sw:${col}"></button>`).join('')}
    </div>
    <div class="insp-label">${isNote ? 'Content' : 'Notes'}</div>
    <textarea class="notes ${isNote ? 'tall' : ''}" id="iNotes" placeholder="${isNote ? 'What you know: facts, links, snippets…' : 'Details, links, next steps…'}">${esc(n.notes)}</textarea>
    ${taskKids(m, id).length ? `<div class="insp-stats">
      ${ring(p, 54, 5.5, c)}
      <div><div class="big">${Math.round(p * 100)}%</div><div class="small">${st.done} of ${st.total} tasks done${st.blocked ? ` · ${st.blocked} blocked` : ''}</div></div>
    </div>` : ''}
    <div class="insp-actions">
      ${n.ox || n.oy ? `<button class="btn-plain" id="iReset" title="Put this node back in the automatic layout">${icon('fit', 'sm')}Reset position</button>` : ''}
      <button class="btn-soft" id="iAdd">${icon('sub', 'sm')}Add subtask</button>
      ${isRoot ? '' : `<button class="btn-danger" id="iDel">${icon('trash', 'sm')}Delete</button>`}
    </div>`;
  box.classList.add('open');

  const title = $('#iText');
  const fitTitle = () => { title.style.height = 'auto'; title.style.height = `${title.scrollHeight}px`; };
  fitTitle();
  const live = (field, el, clean = (v) => v) => {
    el.addEventListener('focus', () => snapshot());
    el.addEventListener('input', () => {
      n[field] = clean(el.value);
      touch(); renderCanvas(); renderSidebar(); renderTopbar();
    });
  };
  live('text', title, (v) => v.replace(/\s*\n\s*/g, ' '));
  title.addEventListener('input', fitTitle);
  title.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === 'Escape') { e.preventDefault(); title.blur(); } });
  live('notes', $('#iNotes'));

  $('#iClose').onclick = () => select(null);
  $('#iAdd').onclick = () => addChildTo(id);
  const reset = $('#iReset'); if (reset) reset.onclick = () => mutate(() => { n.ox = 0; n.oy = 0; });
  if (!isRoot) {
    $('#iDel').onclick = () => deleteNode(id);
    $('#iKind').onclick = (e) => { const b = e.target.closest('button'); if (b) mutate(() => { n.kind = b.dataset.v; }); };
  }
  if (!isRoot && !isNote) {
    $('#iStatus').onclick = (e) => { const b = e.target.closest('button'); if (b) mutate(() => { n.status = b.dataset.v; }); };
    $('#iPrio').onclick = (e) => { const b = e.target.closest('button'); if (b) mutate(() => { n.priority = b.dataset.v; }); };
    // Commit only on Enter or blur: saving on every keystroke re-rendered the panel mid-typing (year became 0002).
    const dueEl = $('#iDue');
    const commitDue = () => {
      if (!dueEl.isConnected) return;
      const v = parseDate(dueEl.value);
      if (v === null) { dueEl.classList.add('invalid'); return; }
      dueEl.classList.remove('invalid');
      if (v !== n.due) mutate(() => { n.due = v; });
      else dueEl.value = fmtDate(n.due);
    };
    dueEl.addEventListener('input', () => dueEl.classList.remove('invalid'));
    dueEl.addEventListener('blur', commitDue);
    dueEl.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') { e.preventDefault(); commitDue(); }
      else if (e.key === 'Escape') { e.preventDefault(); dueEl.value = fmtDate(n.due); dueEl.classList.remove('invalid'); dueEl.blur(); }
    });
    const nat = $('#iDueNative');
    $('#iDuePick').onclick = () => { try { nat.showPicker(); } catch { nat.focus(); } };
    nat.onchange = () => { if (nat.value && nat.value !== n.due) mutate(() => { n.due = nat.value; }); };
    const clr = $('#iDueClear'); if (clr) clr.onclick = () => mutate(() => { n.due = ''; });
  }
  $('#iColor').onclick = (e) => { const b = e.target.closest('button'); if (b) mutate(() => { n.color = b.dataset.v; }); };
}

/* ── view (pan / zoom) ─────────────────────────────── */
let settleTimer = 0;
function applyView() {
  const { x, y, k } = state.view;
  world.style.transform = `translate(${x}px, ${y}px) scale(${k})`;
  // Fast GPU layer while moving; drop it once idle so text is re-rendered sharp at the new zoom.
  world.classList.add('moving');
  clearTimeout(settleTimer);
  settleTimer = setTimeout(() => world.classList.remove('moving'), 160);
  canvas.style.backgroundSize = `${28 * k}px ${28 * k}px`;
  canvas.style.backgroundPosition = `${x}px ${y}px`;
  $('#zoomPct').textContent = `${Math.round(k * 100)}%`;
}
let viewToken = 0;
function setView(target, animate = true) {
  const my = ++viewToken;
  if (!animate) { state.view = target; applyView(); return; }
  const from = { ...state.view }, t0 = performance.now();
  const step = (now) => {
    if (my !== viewToken) return;
    const t = Math.min(1, (now - t0) / 380), e = 1 - Math.pow(1 - t, 3);
    state.view = { x: from.x + (target.x - from.x) * e, y: from.y + (target.y - from.y) * e, k: from.k + (target.k - from.k) * e };
    applyView();
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
function zoomAt(mx, my, factor, animate = false) {
  const { x, y, k } = state.view;
  const nk = clamp(k * factor, 0.2, 2.5);
  const target = { k: nk, x: mx - ((mx - x) / k) * nk, y: my - ((my - y) / k) * nk };
  setView(target, animate);
}
function inspectorWidth() { return $('#inspector').classList.contains('open') ? 352 : 0; }
function fit(animate = true, ignoreInspector = false) {
  const ids = Object.keys(state.pos);
  if (!ids.length) return;
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const id of ids) {
    const p = state.pos[id];
    x0 = Math.min(x0, p.x - p.w / 2); x1 = Math.max(x1, p.x + p.w / 2);
    y0 = Math.min(y0, p.y - p.h / 2); y1 = Math.max(y1, p.y + p.h / 2);
  }
  const r = canvas.getBoundingClientRect();
  const iw = ignoreInspector ? 0 : inspectorWidth();
  const pad = 70, availW = r.width - iw - pad * 2, availH = r.height - pad * 2 - 50;
  const k = clamp(Math.min(availW / (x1 - x0), availH / (y1 - y0)), 0.25, 1.1);
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  setView({ k, x: (r.width - iw) / 2 - cx * k, y: (r.height - 30) / 2 - cy * k }, animate);
}
function ensureVisible(id, center = false) {
  const p = state.pos[id]; if (!p) return;
  const r = canvas.getBoundingClientRect();
  const { x, y, k } = state.view;
  const sx = p.x * k + x, sy = p.y * k + y;
  const right = r.width - inspectorWidth() - 40;
  if (!center && sx - (p.w * k) / 2 > 40 && sx + (p.w * k) / 2 < right && sy > 50 && sy < r.height - 80) return;
  setView({ k, x: (r.width - inspectorWidth()) / 2 - p.x * k, y: r.height / 2 - p.y * k });
}

/* ── selection & editing ───────────────────────────── */
function select(id) {
  if (state.editing && state.editing !== id) commitEdit();
  state.sel = id;
  for (const k in els) els[k].classList.toggle('selected', k === id);
  renderInspector();
  if (id) requestAnimationFrame(() => ensureVisible(id));
}

function startEdit(id, initial = null, fresh = false) {
  const el = els[id]; if (!el) return;
  state.editing = id; state.editFresh = fresh;
  el.classList.add('editing');
  const t = el.querySelector('.node-text');
  t.setAttribute('contenteditable', 'plaintext-only');
  if (initial != null) t.textContent = initial;
  t.focus();
  const range = document.createRange();
  range.selectNodeContents(t);
  if (initial != null) range.collapse(false);
  const s = getSelection(); s.removeAllRanges(); s.addRange(range);
  t.addEventListener('input', () => relayout(true));
  t.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') { e.preventDefault(); commitEdit(); if (!e.shiftKey && fresh && M().nodes[id] && id !== M().root) addSibling(id); }
    else if (e.key === 'Escape') { e.preventDefault(); cancelEdit(); }
    else if (e.key === 'Tab') { e.preventDefault(); commitEdit(); if (M().nodes[id]) addChildTo(id); }
  });
  t.addEventListener('blur', () => { if (state.editing === id) commitEdit(); });
}
function commitEdit() {
  const id = state.editing; if (!id) return;
  state.editing = null;
  const t = els[id] && els[id].querySelector('.node-text');
  const text = (t ? t.textContent : '').replace(/\s+/g, ' ').trim();
  const n = M().nodes[id];
  if (!n) return;
  if (!text) {
    if (state.editFresh && id !== M().root) {
      state.undo.pop(); // the add itself is discarded
      const parent = n.parent; removeNode(id); state.sel = parent; touch();
    }
    render(); return;
  }
  if (text !== n.text) { if (!state.editFresh) snapshot(); n.text = text; touch(); }
  render();
}
function cancelEdit() {
  const id = state.editing; if (!id) return;
  if (state.editFresh) { const t = els[id].querySelector('.node-text'); t.textContent = ''; commitEdit(); return; }
  state.editing = null; render();
}

/* ── structural actions ────────────────────────────── */
function addChildTo(pid, side = '') {
  if (state.editing) commitEdit();
  if (!M().nodes[pid]) return;
  snapshot();
  const p = N(pid); p.collapsed = false;
  const n = createChild(M(), pid, '', side ? { side } : {});
  state.sel = n.id; touch(); render();
  startEdit(n.id, '', true);
  requestAnimationFrame(() => ensureVisible(n.id));
}
function addSibling(id) {
  if (id === M().root) return addChildTo(id);
  if (state.editing) commitEdit();
  if (!M().nodes[id]) return;
  snapshot();
  const n = N(id), p = N(n.parent);
  const s = createChild(M(), p.id, '', p.id === M().root ? { side: n.side } : {}, p.children.indexOf(id) + 1);
  state.sel = s.id; touch(); render();
  startEdit(s.id, '', true);
  requestAnimationFrame(() => ensureVisible(s.id));
}
function deleteNode(id) {
  if (id === M().root) return;
  const n = N(id), p = N(n.parent);
  const i = p.children.indexOf(id);
  const next = p.children[i + 1] || p.children[i - 1] || p.id;
  const count = 1 + countDesc(M(), id);
  mutate(() => { removeNode(id); state.sel = next; });
  toast(`Deleted ${count > 1 ? `${count} nodes` : `“${n.text || 'node'}”`} · Ctrl+Z to undo`);
}
function toggleCollapse(id) {
  const n = N(id);
  if (!n.children.length || id === M().root) return;
  mutate(() => { n.collapsed = !n.collapsed; if (n.collapsed && state.sel && state.sel !== id && isAncestor(id, state.sel)) state.sel = id; });
}
function toggleDone(id) {
  if (id === M().root || N(id).kind === 'note') return;
  const n = N(id);
  mutate(() => { n.status = n.status === 'done' ? 'todo' : 'done'; });
}
function cycleStatus(id) {
  if (id === M().root || N(id).kind === 'note') return;
  const order = ['todo', 'doing', 'done'];
  const n = N(id);
  mutate(() => { n.status = order[(order.indexOf(n.status) + 1) % order.length]; });
}
function navigate(key) {
  const id = state.sel; if (!id) return select(M().root);
  const n = N(id), s = sideOf(id);
  const kids = n.collapsed ? [] : n.children;
  const mid = (arr) => arr[Math.floor((arr.length - 1) / 2)];
  if (key === 'ArrowRight' || key === 'ArrowLeft') {
    const dir = key === 'ArrowRight' ? 1 : -1;
    if (id === M().root) { const k = kids.filter((c) => sideOf(c) === dir); if (k.length) select(mid(k)); return; }
    if (s === dir) { if (kids.length) select(mid(kids)); } else select(n.parent);
  } else {
    const p = N(n.parent); if (!p) return;
    let sib = p.children;
    if (p.id === M().root) sib = sib.filter((c) => sideOf(c) === s);
    const j = sib.indexOf(id) + (key === 'ArrowDown' ? 1 : -1);
    if (sib[j]) select(sib[j]);
  }
}

/* ── maps ──────────────────────────────────────────── */
function openMap(id, { fitView = true } = {}) {
  if (state.editing) commitEdit();
  const m = state.maps.find((x) => x.id === id); if (!m) return;
  state.map = m; state.undo = []; state.redo = []; state.shown = {};
  state.sel = null;
  render();
  if (fitView) fit(false);
}
async function createMap() {
  const m = newMap('');
  state.maps.push(m);
  openMap(m.id);
  dirty.add(m.id);
  state.sel = m.root;
  renderInspector();
  startEdit(m.root, '', false);
  touch();
}
async function deleteMap(id) {
  const m = state.maps.find((x) => x.id === id); if (!m) return;
  const ok = await confirmDialog('Delete this map?', `“${esc(m.name)}” and all ${countDesc(m, m.root)} of its nodes will be permanently deleted.`, 'Delete map');
  if (!ok) return;
  await api.deleteMap(id);
  dirty.delete(id);
  state.maps = state.maps.filter((x) => x.id !== id);
  if (!state.maps.length) { const s = newMap('My Projects'); state.maps.push(s); dirty.add(s.id); }
  if (M().id === id) openMap(state.maps[0].id); else renderSidebar();
  flushSaves();
  toast('Map deleted');
}

/* ── export ────────────────────────────────────────── */
async function exportPNG() {
  if (state.editing) commitEdit();
  const prevView = { ...state.view }, prevSel = state.sel;
  document.body.classList.add('exporting');
  select(null);
  fit(false, true);
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  await new Promise((r) => setTimeout(r, 120));
  const r = canvas.getBoundingClientRect();
  try {
    const ok = await api.exportPNG({ x: r.x, y: r.y, width: r.width, height: r.height }, M().name);
    if (ok) toast('Image exported');
  } finally {
    document.body.classList.remove('exporting');
    state.view = prevView; applyView();
    if (prevSel && M().nodes[prevSel]) select(prevSel);
  }
}
async function exportJSON() { if (await api.exportJSON(M())) toast('Map exported'); }
async function importJSON() {
  const data = await api.importJSON();
  if (!data) return;
  const m = normalizeMap(data.error ? null : data);
  if (!m) { toast('That file is not an AmmA mind map'); return; }
  m.id = uid(); m.updatedAt = Date.now();
  state.maps.push(m);
  openMap(m.id);
  touch();
  toast(`Imported “${m.name}”`);
}

/* ── search ────────────────────────────────────────── */
function applySearch() {
  const q = state.search.trim().toLowerCase();
  for (const id in els) {
    const n = N(id);
    const hit = !!q && (n.text.toLowerCase().includes(q) || n.notes.toLowerCase().includes(q));
    els[id].classList.toggle('hit', hit);
    els[id].classList.toggle('dim', !!q && !hit);
    if (paths[id]) paths[id].classList.toggle('dim', !!q && !hit);
  }
}
function searchHits() {
  const q = state.search.trim().toLowerCase();
  if (!q) return [];
  return Object.values(M().nodes).filter((n) => n.text.toLowerCase().includes(q) || n.notes.toLowerCase().includes(q)).map((n) => n.id);
}
function revealNode(id) {
  // Expand collapsed ancestors so the node is visible.
  let changed = false, n = N(id);
  while (n.parent) { n = N(n.parent); if (n.collapsed) { n.collapsed = false; changed = true; } }
  if (changed) { touch(); renderCanvas(); }
  select(id);
  requestAnimationFrame(() => ensureVisible(id, true));
}

/* ── UI helpers ────────────────────────────────────── */
let toastTimer = null;
function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}
function confirmDialog(title, body, action) {
  return new Promise((resolve) => {
    const modal = $('#modal');
    modal.innerHTML = `<div class="dialog"><h3>${esc(title)}</h3><p>${body}</p>
      <div class="row"><button class="cancel">Cancel</button><button class="confirm">${esc(action)}</button></div></div>`;
    modal.classList.add('open');
    const done = (v) => { modal.classList.remove('open'); document.removeEventListener('keydown', onKey, true); resolve(v); };
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } if (e.key === 'Enter') { e.stopPropagation(); done(true); } };
    document.addEventListener('keydown', onKey, true);
    modal.querySelector('.cancel').onclick = () => done(false);
    modal.querySelector('.confirm').onclick = () => done(true);
    modal.onclick = (e) => { if (e.target === modal) done(false); };
    modal.querySelector('.confirm').focus();
  });
}

/* ── canvas interactions ───────────────────────────── */
let pan = null, drag = null;
const toWorld = (cx, cy) => {
  const r = canvas.getBoundingClientRect();
  return { x: (cx - r.left - state.view.x) / state.view.k, y: (cy - r.top - state.view.y) / state.view.k };
};

canvas.addEventListener('mousedown', (e) => {
  if (e.target.closest('#zoombar, #hints, #inspector, #capture')) return;
  if (e.target.closest('.fold, .add-btn, .st-dot') && e.button === 0) return;
  if (e.button === 2 || e.button === 1) {
    e.preventDefault();
    if (state.editing) commitEdit();
    pan = { sx: e.clientX, sy: e.clientY, vx: state.view.x, vy: state.view.y, moved: false, button: e.button };
    viewToken++;
    canvas.classList.add('panning');
    return;
  }
  const nodeEl = e.target.closest('.node');
  if (nodeEl && nodeEl.dataset.id === state.editing) return;
  if (state.editing) commitEdit();
  if (nodeEl && e.button === 0) {
    const id = nodeEl.dataset.id;
    select(id);
    drag = { id, sx: e.clientX, sy: e.clientY, started: false, target: null, zone: null };
    return;
  }
  if (e.button === 0) {
    e.preventDefault();
    pan = { sx: e.clientX, sy: e.clientY, vx: state.view.x, vy: state.view.y, moved: false };
    viewToken++;
    canvas.classList.add('panning');
  }
});

function clearDropMarks() { nodesLayer.querySelectorAll('.drop-into, .drop-before, .drop-after').forEach((el) => el.classList.remove('drop-into', 'drop-before', 'drop-after')); }

window.addEventListener('mousemove', (e) => {
  if (pan) {
    const dx = e.clientX - pan.sx, dy = e.clientY - pan.sy;
    if (Math.abs(dx) + Math.abs(dy) > 3) pan.moved = true;
    state.view.x = pan.vx + dx; state.view.y = pan.vy + dy; applyView();
    return;
  }
  if (!drag) return;
  const dx = e.clientX - drag.sx, dy = e.clientY - drag.sy;
  if (!drag.started) {
    if (Math.hypot(dx, dy) < 6 || drag.id === M().root) return;
    drag.started = true;
    drag.sub = subtreeIds(drag.id);
    animToken++; // stop any running layout animation
    els[drag.id].classList.add('dragging');
    canvas.classList.add('moving');
  }
  const k = state.view.k;
  drag.dx = dx / k; drag.dy = dy / k;
  drag.reparent = e.shiftKey;
  const cur = { ...state.pos };
  for (const id of drag.sub) cur[id] = { ...state.pos[id], x: state.pos[id].x + drag.dx, y: state.pos[id].y + drag.dy };
  applyPositions(cur);
  els[drag.id].classList.toggle('reparenting', drag.reparent);
  clearDropMarks();
  drag.target = null; drag.zone = null;
  if (!drag.reparent) return;
  const under = document.elementFromPoint(e.clientX, e.clientY);
  const tEl = under && under.closest('.node');
  if (tEl && tEl.dataset.id !== drag.id && !isAncestor(drag.id, tEl.dataset.id)) {
    const tid = tEl.dataset.id;
    const r = tEl.getBoundingClientRect();
    const rel = (e.clientY - r.top) / r.height;
    let zone = 'into';
    if (tid !== M().root) zone = rel < 0.28 ? 'before' : rel > 0.72 ? 'after' : 'into';
    drag.target = tid; drag.zone = zone;
    tEl.classList.add(`drop-${zone}`);
  }
});

window.addEventListener('mouseup', (e) => {
  if (pan) {
    canvas.classList.remove('panning');
    if (!pan.moved && pan.button === undefined && e.target.closest('#canvas') && !e.target.closest('.node, #zoombar, #hints, #inspector, #capture')) select(null);
    pan = null;
    return;
  }
  if (!drag) return;
  const d = drag; drag = null;
  if (!d.started) return;
  clearDropMarks();
  canvas.classList.remove('moving');
  if (els[d.id]) els[d.id].classList.remove('dragging', 'reparenting');
  const m = M(), n = N(d.id);
  const w = toWorld(e.clientX, e.clientY);
  if (d.reparent && d.target) {
    mutate(() => {
      n.ox = 0; n.oy = 0;
      const old = N(n.parent);
      old.children = old.children.filter((c) => c !== d.id);
      if (d.zone === 'into') {
        const t = N(d.target);
        t.children.push(d.id); t.collapsed = false; n.parent = t.id;
        n.side = t.id === m.root ? (w.x < 0 ? 'left' : 'right') : '';
      } else {
        const t = N(d.target), p = N(t.parent);
        p.children.splice(p.children.indexOf(t.id) + (d.zone === 'after' ? 1 : 0), 0, d.id);
        n.parent = p.id;
        n.side = p.id === m.root ? t.side : '';
      }
    });
  } else if (!d.reparent) {
    mutate(() => { n.ox = (n.ox || 0) + d.dx; n.oy = (n.oy || 0) + d.dy; });
  } else {
    relayout(false); // re-parent drag dropped on empty space: snap back
  }
});

canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('click', (e) => {
  const add = e.target.closest('.add-btn');
  if (add) { e.stopPropagation(); addChildTo(add.dataset.add, add.dataset.side || ''); return; }
  const chk = e.target.closest('.st-dot');
  if (chk) { e.stopPropagation(); toggleDone(chk.dataset.done); return; }
  const f = e.target.closest('.fold');
  if (f) { e.stopPropagation(); toggleCollapse(f.dataset.fold); }
});
canvas.addEventListener('dblclick', (e) => {
  const el = e.target.closest('.node');
  if (e.target.closest('.add-btn, .st-dot')) return;
  if (el && !e.target.closest('.fold')) startEdit(el.dataset.id);
  else if (!el && !e.target.closest('#zoombar, #hints, #inspector, #capture')) fit();
});
canvas.addEventListener('wheel', (e) => {
  if (e.target.closest('#inspector, #capture')) return;
  e.preventDefault();
  const r = canvas.getBoundingClientRect();
  if (e.shiftKey && !e.ctrlKey) { state.view.x -= e.deltaY; applyView(); return; }
  zoomAt(e.clientX - r.left, e.clientY - r.top, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0016)));
}, { passive: false });

/* ── keyboard ──────────────────────────────────────── */
document.addEventListener('keydown', (e) => {
  if ($('#modal').classList.contains('open')) return;
  const ctrl = e.ctrlKey || e.metaKey;
  const inField = e.target.closest('input, textarea, [contenteditable]');
  if (ctrl && e.key.toLowerCase() === 'k') { e.preventDefault(); $('#capInput').focus(); return; }
  if (ctrl && e.key.toLowerCase() === 'f') { e.preventDefault(); $('#search').focus(); $('#search').select(); return; }
  if (inField) return;
  const id = state.sel;
  if (ctrl) {
    const k = e.key.toLowerCase();
    if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
    else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redo(); }
    else if (k === 'n') { e.preventDefault(); createMap(); }
    else if (k === '0') { e.preventDefault(); fit(); }
    return;
  }
  if (e.altKey) return;
  switch (e.key) {
    case 'Tab': e.preventDefault(); addChildTo(id || M().root); return;
    case 'Enter': e.preventDefault(); if (id) addSibling(id); return;
    case 'Delete': case 'Backspace': e.preventDefault(); if (id) deleteNode(id); return;
    case 'F2': e.preventDefault(); if (id) startEdit(id); return;
    case ' ': e.preventDefault(); if (id) cycleStatus(id); return;
    case 'Escape': select(null); return;
    case 'ArrowUp': case 'ArrowDown': case 'ArrowLeft': case 'ArrowRight': e.preventDefault(); navigate(e.key); return;
    case '.': fit(); return;
    case '+': case '=': { const r = canvas.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, 1.2, true); return; }
    case '-': { const r = canvas.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, 1 / 1.2, true); return; }
    default:
      if (id && e.key.length === 1) { e.preventDefault(); startEdit(id, e.key); }
  }
});

/* ── chrome wiring ─────────────────────────────────── */
function wire() {
  document.body.classList.add(api.platform);
  $('#newMap').innerHTML = `${icon('plus')}New mind map`;
  $('.search-ico').innerHTML = icon('search', 'sm');
  $('#undoBtn').innerHTML = icon('undo');
  $('#redoBtn').innerHTML = icon('redo');
  $('#zoomIn').innerHTML = icon('plus', 'sm');
  $('#zoomOut').innerHTML = icon('minus', 'sm');
  $('#fitBtn').innerHTML = icon('fit', 'sm');
  $('#tidyBtn').innerHTML = icon('tidy', 'sm');
  $('#tidyBtn').onclick = tidyLayout;
  $('#exportBtn').innerHTML = `${icon('share', 'sm')}Export`;
  const menu = $('#exportMenu');
  menu.querySelector('[data-act=png]').innerHTML = `${icon('image', 'sm')}Export as PNG image`;
  menu.querySelector('[data-act=json]').innerHTML = `${icon('file', 'sm')}Export as JSON`;
  menu.querySelector('[data-act=import]').innerHTML = `${icon('upload', 'sm')}Import JSON…`;

  $('#newMap').onclick = createMap;
  $('#capIco').innerHTML = icon('spark');
  $('#capGo').innerHTML = icon('enter', 'sm');
  $('#settingsBtn').innerHTML = icon('gear');
  $('#settingsBtn').onclick = () => openSettings();
  const cap = $('#capInput');
  cap.addEventListener('input', autosizeCapture);
  cap.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); captureItem(); }
    if (e.key === 'Escape') { cap.blur(); }
  });
  $('#capGo').onclick = captureItem;
  $('#undoBtn').onclick = undo;
  $('#redoBtn').onclick = redo;
  $('#fitBtn').onclick = () => fit();
  $('#zoomPct').onclick = () => { const r = canvas.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, 1 / state.view.k, true); };
  $('#zoomIn').onclick = () => { const r = canvas.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, 1.2, true); };
  $('#zoomOut').onclick = () => { const r = canvas.getBoundingClientRect(); zoomAt(r.width / 2, r.height / 2, 1 / 1.2, true); };

  $('#exportBtn').onclick = (e) => { e.stopPropagation(); menu.classList.toggle('open'); };
  document.addEventListener('mousedown', (e) => { if (!e.target.closest('.menu-wrap')) menu.classList.remove('open'); });
  menu.onclick = (e) => {
    const b = e.target.closest('button'); if (!b) return;
    menu.classList.remove('open');
    ({ png: exportPNG, json: exportJSON, import: importJSON })[b.dataset.act]();
  };

  $('#mapList').onclick = (e) => {
    const del = e.target.closest('[data-del]');
    if (del) { e.stopPropagation(); deleteMap(del.dataset.del); return; }
    const item = e.target.closest('[data-map]');
    if (item && item.dataset.map !== M().id) openMap(item.dataset.map);
  };
  $('#upcoming').onclick = (e) => { const it = e.target.closest('[data-goto]'); if (it) revealNode(it.dataset.goto); };

  const search = $('#search');
  search.addEventListener('input', () => { state.search = search.value; applySearch(); });
  let hitIdx = 0;
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') { search.value = ''; state.search = ''; applySearch(); search.blur(); }
    if (e.key === 'Enter') {
      const hits = searchHits();
      if (hits.length) { revealNode(hits[hitIdx++ % hits.length]); applySearch(); }
    }
  });

  window.addEventListener('resize', () => applyView());
  setInterval(() => { if (M()) renderSidebar(); }, 60000);
  api.onExternalChange(applyExternalChange);
  api.onFlush(async () => { if (state.editing) commitEdit(); await flushSaves(); api.flushed(); });
}

/* ── AI capture: type anything, Claude files it in the right place ── */
let capturing = false;
function autosizeCapture() { const t = $('#capInput'); t.style.height = 'auto'; t.style.height = `${Math.min(t.scrollHeight, 160)}px`; }

async function captureItem() {
  const input = $('#capInput');
  const text = input.value.trim();
  if (!text || capturing) return;
  if (state.editing) commitEdit();
  capturing = true;
  $('#capture').classList.add('busy');
  input.readOnly = true;
  let res;
  try { res = await api.aiFile(text, state.maps); } finally {
    capturing = false; input.readOnly = false;
    $('#capture').classList.remove('busy');
  }
  if (!res.ok) {
    if (res.error === 'NO_KEY') openSettings('Add your Claude API key so AmmA can file your notes.');
    else toast(res.error, 5000);
    return;
  }
  applyPlacement(res.placement, text);
  input.value = ''; autosizeCapture();
}

function applyPlacement(p, original) {
  let m = state.maps.find((x) => x.id === p.map_id);
  if (!m && !p.map_id) {
    m = newMap((p.new_map_name || 'Inbox').trim());
    state.maps.push(m);
  }
  if (!m) m = M(); // unknown id: fall back to the open map
  if (M() !== m) openMap(m.id, { fitView: false });
  snapshot();
  let parent = m.nodes[p.parent_id] || m.nodes[m.root];
  const kind = p.kind === 'task' ? 'task' : 'note';
  if (p.new_group && p.new_group.trim()) parent = createChild(m, parent.id, p.new_group.trim(), { kind });
  const n = createChild(m, parent.id, (p.title || '').trim() || original.slice(0, 60), {
    kind,
    priority: kind === 'task' && PRIORITY[p.priority] ? p.priority : 'none',
    due: kind === 'task' && /^\d{4}-\d{2}-\d{2}$/.test(p.due || '') ? p.due : '',
    notes: (p.notes || '').trim(),
  });
  for (let a = N(n.parent); a; a = a.parent ? N(a.parent) : null) a.collapsed = false;
  touch();
  render();
  select(n.id);
  requestAnimationFrame(() => {
    ensureVisible(n.id, true);
    const el = els[n.id];
    if (el) { el.classList.add('just-filed'); setTimeout(() => el.classList.remove('just-filed'), 2400); }
  });
  const where = [m.name, ...pathOf(n.id).slice(1)].join(' › ');
  toast(`Filed in ${where}${p.reason ? ` · ${p.reason}` : ''}`, 6000);
}

async function openSettings(message = '') {
  const st = await api.aiStatus();
  const src = {
    stored: 'a key saved in AmmA (encrypted)',
    env: 'the ANTHROPIC_API_KEY environment variable',
    default: 'your "ant auth login" sign-in, if you have one',
  }[st.source];
  const modal = $('#modal');
  modal.innerHTML = `<div class="dialog settings">
    <h3>${icon('spark')}AI filing</h3>
    ${message ? `<div class="callout">${esc(message)}</div>` : ''}
    <p>When you capture something, AmmA sends it together with the outline of your maps to Claude (${esc(st.model)}), which decides where it belongs.</p>
    <div class="insp-label">Claude API key</div>
    <input type="password" class="field" id="keyInput" placeholder="${st.source === 'stored' ? 'Saved. Paste a new key to replace it' : 'sk-ant-…'}" spellcheck="false" autocomplete="off">
    <p class="small">Currently using ${esc(src)}. A saved key is encrypted with your system keychain and stays on this computer.</p>
    <div class="row">
      ${st.source === 'stored' ? '<button class="cancel" id="keyRemove">Remove key</button>' : ''}
      <span style="flex:1"></span>
      <button class="cancel" id="keyClose">Close</button>
      <button class="confirm primary" id="keySave">Save</button>
    </div></div>`;
  modal.classList.add('open');
  const close = () => { modal.classList.remove('open'); document.removeEventListener('keydown', onKey, true); };
  const save = async () => {
    const v = $('#keyInput').value.trim();
    if (!v) { close(); return; }
    const r = await api.aiSetKey(v);
    if (!r.ok) { toast(r.error, 5000); return; }
    close(); toast('API key saved');
  };
  const onKey = (e) => {
    if (e.key === 'Escape') { e.stopPropagation(); close(); }
    if (e.key === 'Enter') { e.stopPropagation(); save(); }
  };
  document.addEventListener('keydown', onKey, true);
  $('#keyClose').onclick = close;
  $('#keySave').onclick = save;
  const rm = $('#keyRemove');
  if (rm) rm.onclick = async () => { await api.aiClearKey(); close(); toast('API key removed'); };
  modal.onclick = (e) => { if (e.target === modal) close(); };
  $('#keyInput').focus();
}


/* ── live updates from other tools (e.g. the AmmA MCP server) ── */
function applyExternalChange({ id, map }) {
  // Never yank the DOM out from under the user while they are typing in the open map.
  const busy = state.editing || (document.activeElement && document.activeElement.closest('#inspector input, #inspector textarea'));
  if (busy && M() && M().id === id) { setTimeout(() => applyExternalChange({ id, map }), 600); return; }
  const i = state.maps.findIndex((m) => m.id === id);
  if (!map) {
    if (i < 0) return;
    const name = state.maps[i].name;
    state.maps.splice(i, 1);
    dirty.delete(id);
    if (!state.maps.length) { const s = newMap('My Projects'); state.maps.push(s); dirty.add(s.id); flushSaves(); }
    if (M().id === id) openMap(state.maps[0].id); else renderSidebar();
    toast(`“${name}” was deleted`);
    return;
  }
  const m = normalizeMap(map);
  if (!m || m.id !== id) return;
  dirty.delete(id); // the newer file on disk wins
  if (i < 0) {
    state.maps.push(m);
    renderSidebar();
    toast(`New map “${m.name}” added`);
    return;
  }
  state.maps[i] = m;
  if (M().id === id) {
    snapshot(); // undo stack keeps working; Ctrl+Z reverts the external change
    state.map = m;
    if (state.sel && !m.nodes[state.sel]) state.sel = null;
    render();
    toast('Map updated');
  } else {
    renderSidebar();
  }
}

/* ── boot ──────────────────────────────────────────── */
(async function boot() {
  wire();
  const raw = await api.listMaps();
  state.maps = raw.map(normalizeMap).filter(Boolean).sort((a, b) => a.createdAt - b.createdAt);
  let firstRun = false;
  if (!state.maps.length) {
    const m = seedMap();
    state.maps.push(m);
    dirty.add(m.id);
    flushSaves();
    firstRun = true;
  }
  const latest = state.maps.reduce((a, b) => (b.updatedAt > a.updatedAt ? b : a));
  openMap(latest.id);
  if (firstRun) setTimeout(() => toast('Welcome to AmmA ✨  Select a node and press Tab to add ideas'), 600);
})();
