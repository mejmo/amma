<div align="center">

<img src="docs/logo.svg" width="112" alt="AmmA logo">

# AmmA

**Mind maps for your projects and everything you know.**

Track tasks without Jira, keep notes where they belong, and let Claude file things for you.

[![Download for Windows](https://img.shields.io/badge/Download-Windows_installer-8b7bff?style=for-the-badge&logo=windows&logoColor=white)](https://github.com/mejmo/amma/releases/latest)

[![Build](https://github.com/mejmo/amma/actions/workflows/build.yml/badge.svg)](https://github.com/mejmo/amma/actions/workflows/build.yml)
[![CI](https://github.com/mejmo/amma/actions/workflows/ci.yml/badge.svg)](https://github.com/mejmo/amma/actions/workflows/ci.yml)
![Electron](https://img.shields.io/badge/Electron-45-47848F?logo=electron&logoColor=white)
![Claude](https://img.shields.io/badge/AI-Claude-c86bff?logo=anthropic&logoColor=white)
![MCP](https://img.shields.io/badge/MCP-server_included-ff5c9a)
[![License](https://img.shields.io/badge/License-Apache_2.0-blue)](LICENSE)

<img src="docs/screenshot.png" alt="AmmA showing a Website Redesign mind map" width="100%">

</div>

## ✨ Features

- **🗺️ Tasks and knowledge in one map.** Every node is a task (status, priority, due date) or a 💡 note for facts, links and decisions.
- **📊 Progress at a glance.** Branches roll up the progress of their subtasks, and the sidebar shows every map with its own ring.
- **✅ Done in one click.** Tick a task right on the node.
- **⏰ Upcoming deadlines.** Due and overdue tasks across all maps, in one list.
- **🤖 AI capture.** Press **Ctrl+K**, type anything, and Claude files it in the right map and branch.
- **🔌 Works with Claude.** The built-in MCP server lets Claude Code and Claude Desktop read and edit your maps, and the app updates live.
- **⌨️ Keyboard first.** Tab, Enter, Space and the arrow keys build a map without touching the mouse.
- **💾 Your data stays local.** Maps are plain JSON files in `%APPDATA%\AmmA`. Export to PNG or JSON at any time.

## 🚀 Get started

1. Download the installer from [Releases](https://github.com/mejmo/amma/releases/latest) and run it.
2. Create a map, select a node and press **Tab** to add ideas.
3. Optional: add your Claude API key in **AI settings** (the gear icon) to turn on AI capture.

### Connect Claude

```powershell
claude mcp add amma --scope user -- node "$env:LOCALAPPDATA\Programs\AmmA\resources\app\mcp\server.mjs"
```

Then ask things like *"what's overdue in AmmA?"* or *"save to AmmA that the staging DB password rotates every 90 days"*.

## ⌨️ Shortcuts

| Key | Action | Key | Action |
| --- | --- | --- | --- |
| **Tab** | Add subtask | **Ctrl+K** | AI capture |
| **Enter** | Add sibling | **Ctrl+F** | Search |
| **Space** | Cycle status | **Ctrl+Z / Y** | Undo / redo |
| **F2** | Rename | **.** | Fit to screen |

## 🛠️ Development

```powershell
npm install
npm start
```

`npm run dist` builds the installer locally. Pushing a `v*` tag builds a signed installer and publishes it as a release.

## 📄 License

[Apache License 2.0](LICENSE). Copyright 2026 DevelMagic s.r.o.

<div align="center"><sub>Made by DevelMagic s.r.o.</sub></div>
