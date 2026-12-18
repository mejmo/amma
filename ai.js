'use strict';
// AI filing: Claude reads the whole knowledge store and decides where a new item belongs.
const Anthropic = require('@anthropic-ai/sdk');
const { betaZodOutputFormat } = require('@anthropic-ai/sdk/helpers/beta/zod');
const { z } = require('zod');

const MODEL = 'claude-opus-5-5';

const Placement = z.object({
  map_id: z.string().describe('Id of the existing map the item belongs in, or "" to create a new map.'),
  new_map_name: z.string().describe('Name for the new map when map_id is "", otherwise "".'),
  parent_id: z.string().describe('Id of the existing node to put the item under. "" means the map root.'),
  new_group: z.string().describe('Title of a new grouping node to create under parent_id first, when no existing node fits and a new sub-topic is warranted. Otherwise "".'),
  title: z.string().describe('Short node title (max ~60 characters), in the language of the item.'),
  notes: z.string().describe('The full content of the item, cleaned up but with no details lost. "" if the title already says everything.'),
  kind: z.enum(['note', 'task']).describe('"task" for something to do, "note" for knowledge, facts, ideas, links, decisions.'),
  priority: z.enum(['none', 'low', 'med', 'high']).describe('Only for tasks with a clear urgency; otherwise "none".'),
  due: z.string().describe('YYYY-MM-DD when the item names a deadline (resolve relative dates against today), otherwise "".'),
  reason: z.string().describe('One short sentence, in the language of the item, saying why it goes there.'),
});

const SYSTEM = `You file new items into AmmA, a personal knowledge store and project tracker made of mind maps.
Each map is a tree. Nodes are either tasks (with a status) or notes (pieces of knowledge).

Given the current store and one new item, choose where the item belongs:
- Prefer the most specific existing node whose topic clearly matches. Put the item under it (parent_id).
- If the right map exists but no node fits well, attach under the closest broader node, and if the item opens a sub-topic that more items will likely join, name a new grouping node in new_group.
- Create a new map (map_id = "") only when the item is unrelated to every existing map.
- Never place an item under a node of kind "note" unless it is clearly a detail of that note.
Write title, notes and reason in the same language as the item. Keep every fact, number, link and name from the item in title or notes.`;

function outlineOf(maps) {
  const lines = [];
  for (const m of maps) {
    lines.push(`# Map "${m.name}" {map_id: ${m.id}, root_id: ${m.root}}`);
    (function walk(id, d) {
      for (const c of m.nodes[id].children) {
        const n = m.nodes[c];
        if (!n) continue;
        const tag = n.kind === 'note' ? 'note' : n.status;
        const hint = n.notes ? ` (notes: ${n.notes.replace(/\s+/g, ' ').slice(0, 100)})` : '';
        lines.push(`${'  '.repeat(d)}- [${tag}] ${n.text}${hint} {id: ${n.id}}`);
        walk(c, d + 1);
      }
    })(m.root, 0);
    lines.push('');
  }
  return lines.join('\n') || '(the store is empty)';
}

function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** Returns a placement; throws an Error with a user-facing message on failure. */
async function fileItem({ text, maps, apiKey, baseURL }) {
  const client = new Anthropic({ ...(apiKey ? { apiKey } : {}), ...(baseURL ? { baseURL } : {}) });
  let res;
  try {
    res = await client.beta.messages.parse({
      model: MODEL,
      max_tokens: 8000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaZodOutputFormat(Placement) },
      system: SYSTEM,
      messages: [{
        role: 'user',
        content: `Today is ${today()}.\n\n<knowledge_store>\n${outlineOf(maps)}</knowledge_store>\n\n<new_item>\n${text}\n</new_item>`,
      }],
    });
  } catch (e) {
    if (e instanceof Anthropic.AuthenticationError) throw new Error('The API key was rejected. Check it in Settings.');
    if (e instanceof Anthropic.RateLimitError) throw new Error('Rate limited by the Claude API. Try again in a moment.');
    if (e instanceof Anthropic.APIConnectionError) throw new Error('Could not reach the Claude API. Check your connection.');
    if (e instanceof Anthropic.APIError) throw new Error(`Claude API error ${e.status ?? ''}: ${e.message}`);
    if (/api key|apiKey|authentication/i.test(String(e && e.message))) throw new Error('NO_KEY');
    throw e;
  }
  if (res.stop_reason === 'refusal') throw new Error('Claude declined to file this item.');
  if (res.stop_reason === 'max_tokens' || !res.parsed_output) throw new Error('Claude did not return a placement. Please try again.');
  return res.parsed_output;
}

module.exports = { fileItem, MODEL };
