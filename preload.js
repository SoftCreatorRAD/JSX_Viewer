const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronAPI', {
  openFileDialog: () => ipcRenderer.invoke('dialog:openFile'),
  readFile: (filePath) => ipcRenderer.invoke('file:read', filePath),
  getStartupFile: () => ipcRenderer.invoke('app:getStartupFile'),
  getHistory: () => ipcRenderer.invoke('history:get'),
  removeFromHistory: (filePath) => ipcRenderer.invoke('history:remove', filePath),
});
