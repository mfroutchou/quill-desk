'use strict';

const { contextBridge, ipcRenderer } = require('electron');

const invoke = (channel, ...args) => ipcRenderer.invoke(channel, ...args);

contextBridge.exposeInMainWorld('quill', {
  platform: process.platform,

  version: () => invoke('app:version'),
  newWindow: () => invoke('app:new-window'),
  tempId: () => invoke('app:temp-id'),

  openDocument: () => invoke('file:open'),
  openFilePath: (filePath) => invoke('file:open-path', filePath),
  saveDocument: (payload) => invoke('file:save'),
  saveDocumentToPath: (payload) => invoke('file:save-path', payload),
  exportPdf: (payload) => invoke('pdf:export', payload),
  printDocument: (payload) => invoke('pdf:print', payload),
  pickImage: () => invoke('image:pick'),
  revealPath: (target) => invoke('shell:open', target),
  readClipboard: () => invoke('clipboard:read'),
  writeClipboard: (text) => invoke('clipboard:write', text),

  windowControl: (action) => invoke('window:control', action),
  isMaximized: () => invoke('window:is-maximized'),
  onWindowState: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('window:state', listener);
    return () => ipcRenderer.removeListener('window:state', listener);
  },
});
