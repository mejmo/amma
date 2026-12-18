'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('api', {
  platform: process.platform,  listMaps: () => ipcRenderer.invoke('maps:list'),
  saveMap: (m) => ipcRenderer.invoke('maps:save', m),
  deleteMap: (id) => ipcRenderer.invoke('maps:delete', id),
  exportJSON: (m) => ipcRenderer.invoke('maps:export-json', m),
  importJSON: () => ipcRenderer.invoke('maps:import-json'),
  exportPNG: (rect, name) => ipcRenderer.invoke('export:png', rect, name),
  aiStatus: () => ipcRenderer.invoke('ai:status'),
  aiSetKey: (key) => ipcRenderer.invoke('ai:set-key', key),
  aiClearKey: () => ipcRenderer.invoke('ai:clear-key'),
  aiFile: (text, maps) => ipcRenderer.invoke('ai:file', { text, maps }),
  onExternalChange: (cb) => ipcRenderer.on('maps:external', (_e, data) => cb(data)),
  onFlush: (cb) => ipcRenderer.on('app:flush', () => cb()),
  flushed: () => ipcRenderer.send('app:flushed'),
});
