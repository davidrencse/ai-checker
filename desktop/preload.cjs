const { contextBridge, ipcRenderer } = require('electron');
const listen = channel => callback => { const run = (event, value) => callback(value); ipcRenderer.on(channel, run); return () => ipcRenderer.off(channel, run); };
contextBridge.exposeInMainWorld('trace', {
  onCopied: listen('copied'),
  onMode: listen('mode'),
  onSettings: listen('settings'),
  copy: text => ipcRenderer.invoke('copy', text),
  copying: () => ipcRenderer.invoke('copying'),
  ready: () => ipcRenderer.invoke('ready'),
  expand: () => ipcRenderer.invoke('expand'),
  shrink: () => ipcRenderer.invoke('shrink'),
  hide: () => ipcRenderer.invoke('hide'),
  quit: () => ipcRenderer.invoke('quit'),
  unsaved: value => ipcRenderer.invoke('unsaved', value),
  settings: () => ipcRenderer.invoke('settings'),
  save: change => ipcRenderer.invoke('save', change),
});
