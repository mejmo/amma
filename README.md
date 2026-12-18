# AmmA: project mind maps and knowledge store

A desktop mind-mapping app for tracking projects without Jira, and for keeping what you know in one place.

```
npm install
npm start
```

## Install and release
- Windows installer: download `AmmA-<version>-windows-x64-setup.exe` from the repository's Releases.
- Build it locally with `npm run dist` (output in `dist/`).
- Release: push a tag such as `v1.0.1`. The **Build installer** workflow uses the tag as the app version, builds the NSIS installer and attaches it to that tag's Release. It signs with Azure Artifact Signing when the `AZURE_*` secrets and variables are set, otherwise the build is unsigned.
- In an installed copy the MCP server is at `%LOCALAPPDATA%\Programs\AmmA\resources\app\mcp\server.mjs` (or under the folder you chose during setup).

## Using it
- A node is either a **task** (status To do / Doing / Done / Blocked, priority, due date, notes) or **knowledge** (a 💡 note: facts, links, ideas, decisions). Switch with **Type** in the side panel.
- Parent nodes show a progress bar rolled up from their subtasks; knowledge nodes don't count toward progress. The root shows overall %.
- The sidebar lists all your maps with progress rings and note counts, plus **Upcoming** deadlines (overdue in red).
- Hover a node and click its **+** to add a subtask. The root has a + on each side.
- Drag any node to move it anywhere. Its subtasks come along. **Shift+drag** onto another node to re-parent it (drop on its top or bottom edge to reorder instead).
- Undo a move with **Reset position** in the side panel, or reset every moved node with the **Tidy layout** button next to the zoom controls.
- Export as PNG or JSON, and import JSON, from the **Export** menu.

## AI capture
Type anything into the bar at the top of the map (**Ctrl+K**) and press Enter. Claude (`claude-opus-5-5`) reads the outline of all your maps and files the item in the best place. It can also create a new sub-topic or a new map when nothing fits. The new node is selected and highlighted, and Ctrl+Z undoes it.

It needs Claude API credentials, either of:
- a key pasted into **AI settings** (the gear in the top bar), stored encrypted with your system keychain;
- `ant auth login`, or the `ANTHROPIC_API_KEY` environment variable.

What is sent to the API: the captured text and an outline of your maps (titles, statuses and the first 100 characters of each node's notes).

## MCP connector
`mcp/server.mjs` is an MCP server that lets Claude (Claude Code, Claude Desktop, …) read and edit your maps. It works on the same files as the app, and a running app picks up its changes live.

Tools: `list_maps`, `get_map`, `search`, `upcoming`, `create_map`, `add_node`, `add_outline`, `update_node`, `move_node`, `delete_node`, `delete_map`.

Claude Code:
```
claude mcp add amma --scope user -- node C:\DEV\claude-projekty\AmmA\mcp\server.mjs
```

Claude Desktop (`claude_desktop_config.json`):
```json
{
  "mcpServers": {
    "amma": { "command": "node", "args": ["C:\\DEV\\claude-projekty\\AmmA\\mcp\\server.mjs"] }
  }
}
```

Then ask things like "save to AmmA that our staging DB password rotates every 90 days", "what's overdue in AmmA?", or "add these tasks to the Website Redesign map: …".

## Keys

| Key | Action |
| --- | --- |
| Ctrl+K | AI capture |
| Tab | Add subtask |
| Enter | Add sibling (while typing a new node: commit and start the next one) |
| Space | Cycle status (to do → doing → done) |
| F2 / double-click / start typing | Rename |
| Del | Delete (Ctrl+Z to undo) |
| Arrows | Move selection |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Ctrl+F | Search (Enter jumps between hits) |
| Ctrl+N | New map |
| . / double-click empty space | Fit to screen |
| Wheel | Zoom |
| Right-drag (anywhere) or drag background | Pan the map |

Data is saved automatically as JSON files in `%APPDATA%/AmmA/maps` (set `AMMA_DATA_DIR` to point the MCP server elsewhere).
