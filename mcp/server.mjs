#!/usr/bin/env node
// AmmA MCP server: lets Claude read and edit your AmmA project mind maps.
// It works on the same files as the desktop app; a running app picks up changes live.
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import * as S from './store.mjs';

const server = new McpServer({ name: 'amma', version: '1.0.0' }, {
  instructions: [
    'AmmA is the user\'s project tracker and personal knowledge store, organised as mind maps.',
    'Nodes are either tasks (status todo/doing/done/blocked, optional priority and due date) or notes (kind "note": knowledge, facts, ideas, links, decisions).',
    'When the user asks to remember, save or file something: call get_map (or list_maps first) to see the structure, pick the most specific matching node, and add it there with add_node (kind "note" for knowledge, "task" for things to do). Put full details in notes. Create a new grouping node or map only when nothing fits.',
    'When the user asks what they know about a topic, use search and get_map and answer from the notes.',
  ].join('\n'),
});

/* ── formatting ────────────────────────────────────── */
const pct = (p) => `${Math.round(p * 100)}%`;

function nodeLine(m, n) {
  let s = `[${n.kind === 'note' ? 'note' : n.status}] ${n.text || '(untitled)'}`;
  if (n.priority !== 'none') s += ` !${n.priority}`;
  if (n.due) s += ` · due ${n.due}${n.status === 'done' ? '' : ` (${S.dueInfo(n.due).label})`}`;
  if (S.taskKids(m, n.id).length) s += ` · ${pct(S.progressOf(m, n.id))}`;
  return `${s} {${n.id}}`;
}

function outline(m, fromId, maxDepth, withNotes) {
  const lines = [];
  const from = m.nodes[fromId];
  const st = S.stats(m, fromId);
  if (fromId === m.root) {
    lines.push(`# ${m.name} {map: ${m.id}, root: ${m.root}}`);
  } else {
    lines.push(`# ${S.pathOf(m, fromId).concat(from.text).join(' › ')} {${from.id}}`);
    lines.push(`status: ${from.status}${from.priority !== 'none' ? `, priority: ${from.priority}` : ''}${from.due ? `, due ${from.due}` : ''}`);
  }
  lines.push(`${pct(S.progressOf(m, fromId))} complete · ${st.done}/${st.total} tasks done · ${st.doing} doing · ${st.blocked} blocked · ${st.overdue} overdue · ${st.notes} notes`);
  if (withNotes && from.notes.trim()) lines.push(`notes: ${from.notes.trim().replace(/\n/g, '\n       ')}`);
  lines.push('');
  (function walk(id, d) {
    for (const c of m.nodes[id].children) {
      const n = m.nodes[c];
      const ind = '  '.repeat(d);
      lines.push(`${ind}- ${nodeLine(m, n)}`);
      if (withNotes && n.notes.trim()) lines.push(`${ind}    notes: ${n.notes.trim().replace(/\n/g, `\n${ind}           `)}`);
      if (maxDepth == null || d + 1 < maxDepth) walk(c, d + 1);
      else if (n.children.length) lines.push(`${ind}  … ${S.countDesc(m, c)} more below`);
    }
  })(fromId, 0);
  if (!from.children.length) lines.push('(no subtasks)');
  return lines.join('\n');
}

/** Parse an indented markdown list into a tree. Supports [ ]/[x]/[doing]/[blocked] and !high/!med/!low, due:YYYY-MM-DD. */
function parseOutline(text) {
  const roots = [];
  const stack = [];
  for (const raw of String(text).split(/\r?\n/)) {
    if (!raw.trim()) continue;
    const indent = raw.match(/^\s*/)[0].replace(/\t/g, '    ').length;
    let t = raw.trim().replace(/^([-*+]|\d+[.)])\s+/, '');
    const f = {};
    const box = t.match(/^\[( |x|X|todo|doing|done|blocked|note)\]\s*/);
    if (box) {
      const v = box[1].toLowerCase();
      if (v === 'note') f.kind = 'note';
      else f.status = v === 'x' ? 'done' : v === ' ' ? 'todo' : v;
      t = t.slice(box[0].length);
    }
    t = t.replace(/\s!(high|med|medium|low)\b/i, (_, p) => { f.priority = p.toLowerCase().startsWith('med') ? 'med' : p.toLowerCase(); return ''; });
    t = t.replace(/\s(?:due:|@)(\d{4}-\d{2}-\d{2})\b/, (_, d) => { f.due = d; return ''; });
    const item = { text: t.trim(), fields: f, children: [] };
    while (stack.length && stack[stack.length - 1].indent >= indent) stack.pop();
    (stack.length ? stack[stack.length - 1].item.children : roots).push(item);
    stack.push({ indent, item });
  }
  return roots;
}

function addTree(m, parentId, items) {
  let count = 0;
  for (const it of items) {
    const n = S.addChild(m, parentId, it.text, it.fields);
    count += 1 + addTree(m, n.id, it.children);
  }
  return count;
}

const ok = (text) => ({ content: [{ type: 'text', text }] });
const fail = (e) => ({ content: [{ type: 'text', text: `Error: ${e.message || e}` }], isError: true });
const tool = (fn) => async (args) => { try { return await fn(args); } catch (e) { return fail(e); } };

/* ── schemas ───────────────────────────────────────── */
const mapRef = z.string().optional().describe('Map id or name (partial names work). May be omitted when only one map exists.');
const nodeRef = z.string().describe('Node id (from get_map), or its exact/unique text.');
const status = z.enum(S.STATUSES);
const priority = z.enum(S.PRIORITIES);
const kind = z.enum(['task', 'note']);
const due = z.string().regex(/^(\d{4}-\d{2}-\d{2})?$/, 'Use YYYY-MM-DD, or an empty string to clear');

/* ── tools ─────────────────────────────────────────── */
server.registerTool('list_maps', {
  title: 'List mind maps',
  description: 'List all AmmA project mind maps with their progress and task counts.',
  inputSchema: {},
  annotations: { readOnlyHint: true },
}, tool(async () => {
  const maps = await S.listMaps();
  if (!maps.length) return ok('No mind maps yet.');
  return ok(maps.map((m) => {
    const s = S.stats(m);
    return `- ${m.name} {map: ${m.id}} · ${pct(S.progressOf(m, m.root))} · ${s.done}/${s.total} done · ${s.doing} doing · ${s.blocked} blocked · ${s.overdue} overdue · ${s.notes} notes · updated ${new Date(m.updatedAt).toISOString().slice(0, 16).replace('T', ' ')}`;
  }).join('\n'));
}));

server.registerTool('get_map', {
  title: 'Read a mind map',
  description: 'Show a map (or one branch of it) as an indented outline: status, priority, due date, progress, notes and node ids.',
  inputSchema: {
    map: mapRef,
    node: z.string().optional().describe('Show only this branch (node id or text). Defaults to the whole map.'),
    depth: z.number().int().min(1).optional().describe('Maximum levels to show.'),
    include_notes: z.boolean().optional().describe('Include node notes (default true).'),
  },
  annotations: { readOnlyHint: true },
}, tool(async ({ map, node, depth, include_notes = true }) => {
  const m = await S.findMap(map);
  return ok(outline(m, S.findNode(m, node).id, depth, include_notes));
}));

server.registerTool('create_map', {
  title: 'Create a mind map',
  description: 'Create a new project mind map, optionally filled from an indented markdown outline (see add_outline for the syntax).',
  inputSchema: {
    name: z.string().min(1).describe('Map name (the central node).'),
    outline: z.string().optional().describe('Optional indented markdown list of branches and tasks.'),
  },
}, tool(async ({ name, outline: text }) => {
  const m = S.newMap(name.trim());
  const n = text ? addTree(m, m.root, parseOutline(text)) : 0;
  await S.saveMap(m);
  return ok(`Created map "${m.name}" {map: ${m.id}} with ${n} nodes.\n\n${outline(m, m.root, null, false)}`);
}));

server.registerTool('add_node', {
  title: 'Add a node',
  description: 'Add one task or knowledge note under a parent node (defaults to the map root, i.e. a new top-level branch).',
  inputSchema: {
    map: mapRef,
    parent: z.string().optional().describe('Parent node id or text. Defaults to the root.'),
    text: z.string().min(1).describe('Short title.'),
    kind: kind.optional().describe('"task" (default) or "note" for knowledge.'),
    status: status.optional(),
    priority: priority.optional(),
    due: due.optional().describe('Due date YYYY-MM-DD.'),
    notes: z.string().optional(),
    position: z.number().int().min(0).optional().describe('Index among the siblings (default: last).'),
  },
}, tool(async ({ map, parent, text, position, ...fields }) => {
  const m = await S.findMap(map);
  const p = S.findNode(m, parent);
  const clean = Object.fromEntries(Object.entries(fields).filter(([, v]) => v !== undefined));
  const n = S.addChild(m, p.id, text.trim(), clean, position);
  await S.saveMap(m);
  return ok(`Added ${nodeLine(m, n)} under "${p.text}".`);
}));

server.registerTool('add_outline', {
  title: 'Add many nodes from an outline',
  description: [
    'Add a whole tree of nodes under a parent from an indented markdown list. Indent child items by 2+ spaces.',
    'Per item you can write: "[note]" for a knowledge note, "[x]" done, "[ ]" to do, "[doing]", "[blocked]" at the start; "!high", "!med", "!low" for priority; "due:2026-12-31" for a due date.',
    'Example:\n- [doing] Backend !high\n  - [x] Schema\n  - API endpoints due:2026-12-20\n- Frontend',
  ].join(' '),
  inputSchema: {
    map: mapRef,
    parent: z.string().optional().describe('Parent node id or text. Defaults to the root.'),
    outline: z.string().min(1),
  },
}, tool(async ({ map, parent, outline: text }) => {
  const m = await S.findMap(map);
  const p = S.findNode(m, parent);
  const items = parseOutline(text);
  if (!items.length) throw new Error('The outline contained no items.');
  const n = addTree(m, p.id, items);
  await S.saveMap(m);
  return ok(`Added ${n} nodes under "${p.text}".\n\n${outline(m, p.id, null, false)}`);
}));

server.registerTool('update_node', {
  title: 'Update a node',
  description: 'Change a node\'s text, status, priority, due date or notes. Renaming the root renames the map.',
  inputSchema: {
    map: mapRef,
    node: nodeRef,
    text: z.string().min(1).optional(),
    kind: kind.optional(),
    status: status.optional(),
    priority: priority.optional(),
    due: due.optional().describe('YYYY-MM-DD, or "" to clear.'),
    notes: z.string().optional().describe('Replaces the notes.'),
    append_notes: z.string().optional().describe('Appended to the existing notes on a new line.'),
  },
}, tool(async ({ map, node, text, append_notes, ...fields }) => {
  const m = await S.findMap(map);
  const n = S.findNode(m, node);
  if (text !== undefined) n.text = text.trim();
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) n[k] = v;
  if (append_notes) n.notes = n.notes ? `${n.notes.replace(/\s+$/, '')}\n${append_notes}` : append_notes;
  await S.saveMap(m);
  return ok(`Updated ${nodeLine(m, n)}${n.notes ? `\nnotes: ${n.notes}` : ''}`);
}));

server.registerTool('move_node', {
  title: 'Move a node',
  description: 'Move a node (with its subtree) under a different parent, or reorder it among its siblings.',
  inputSchema: {
    map: mapRef,
    node: nodeRef,
    new_parent: z.string().describe('New parent node id or text (use the root to make it a top-level branch).'),
    position: z.number().int().min(0).optional().describe('Index among the new siblings (default: last).'),
  },
}, tool(async ({ map, node, new_parent, position }) => {
  const m = await S.findMap(map);
  const n = S.findNode(m, node), p = S.findNode(m, new_parent);
  if (n.id === m.root) throw new Error('The root cannot be moved.');
  if (S.isAncestor(m, n.id, p.id)) throw new Error('Cannot move a node into its own subtree.');
  const old = m.nodes[n.parent];
  old.children = old.children.filter((c) => c !== n.id);
  const kids = p.children;
  if (position == null || position > kids.length) kids.push(n.id); else kids.splice(position, 0, n.id);
  n.parent = p.id; n.ox = 0; n.oy = 0; p.collapsed = false;
  n.side = p.id === m.root ? (n.side || S.pickSide(m)) : '';
  await S.saveMap(m);
  return ok(`Moved "${n.text}" under "${p.text}".`);
}));

server.registerTool('delete_node', {
  title: 'Delete a node',
  description: 'Delete a node and everything under it.',
  inputSchema: { map: mapRef, node: nodeRef },
  annotations: { destructiveHint: true },
}, tool(async ({ map, node }) => {
  const m = await S.findMap(map);
  const n = S.findNode(m, node);
  if (n.id === m.root) throw new Error('The root cannot be deleted; use delete_map to remove the whole map.');
  const count = 1 + S.countDesc(m, n.id);
  S.removeNode(m, n.id);
  await S.saveMap(m);
  return ok(`Deleted "${n.text}"${count > 1 ? ` and ${count - 1} nodes under it` : ''}.`);
}));

server.registerTool('delete_map', {
  title: 'Delete a mind map',
  description: 'Permanently delete a whole mind map. Only do this when the user explicitly asks.',
  inputSchema: { map: z.string().describe('Map id or name.') },
  annotations: { destructiveHint: true },
}, tool(async ({ map }) => {
  const m = await S.findMap(map);
  await S.deleteMapFile(m.id);
  return ok(`Deleted map "${m.name}" (${Object.keys(m.nodes).length} nodes).`);
}));

server.registerTool('search', {
  title: 'Search nodes',
  description: 'Find nodes whose text or notes contain the query, across all maps or one map. Can also filter by status.',
  inputSchema: {
    query: z.string().optional().describe('Text to look for (case-insensitive). Omit to list by status only.'),
    map: z.string().optional().describe('Limit to one map (id or name).'),
    status: status.optional(),
  },
  annotations: { readOnlyHint: true },
}, tool(async ({ query = '', map, status: st }) => {
  const maps = map ? [await S.findMap(map)] : await S.listMaps();
  const q = query.trim().toLowerCase();
  const out = [];
  for (const m of maps) {
    for (const n of Object.values(m.nodes)) {
      if (n.id === m.root) continue;
      if (st && n.status !== st) continue;
      if (q && !n.text.toLowerCase().includes(q) && !n.notes.toLowerCase().includes(q)) continue;
      out.push(`- ${m.name} › ${S.pathOf(m, n.id).slice(1).concat('').join(' › ')}${nodeLine(m, n)}`);
    }
  }
  return ok(out.length ? `${out.length} match(es):\n${out.join('\n')}` : 'No matches.');
}));

server.registerTool('upcoming', {
  title: 'Upcoming deadlines',
  description: 'List unfinished tasks with due dates: overdue ones and those due in the next N days, across all maps.',
  inputSchema: {
    days: z.number().int().min(0).optional().describe('Look-ahead window in days (default 14).'),
    map: z.string().optional().describe('Limit to one map (id or name).'),
  },
  annotations: { readOnlyHint: true },
}, tool(async ({ days = 14, map }) => {
  const maps = map ? [await S.findMap(map)] : await S.listMaps();
  const rows = [];
  for (const m of maps) {
    for (const n of Object.values(m.nodes)) {
      if (!n.due || n.status === 'done' || n.kind === 'note') continue;
      const d = S.dueInfo(n.due);
      if (d.days <= days) rows.push({ d, line: `- ${n.due} (${d.label}) · ${m.name} › ${S.pathOf(m, n.id).slice(1).concat('').join(' › ')}${nodeLine(m, n)}` });
    }
  }
  rows.sort((a, b) => a.d.days - b.d.days);
  return ok(rows.length ? rows.map((r) => r.line).join('\n') : `Nothing due in the next ${days} days, and nothing overdue.`);
}));

await server.connect(new StdioServerTransport());
