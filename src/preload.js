require('@smartspectra/node-sdk/preload');
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('alibi', {
  config: () => ipcRenderer.invoke('config'),
  call: () => ipcRenderer.send('call'),
  log: (line) => ipcRenderer.send('log', line),
  shot: () => ipcRenderer.invoke('shot'),
  done: () => ipcRenderer.send('done'),
  toPeer: (m) => ipcRenderer.send('peer', m),
  onPeer: (cb) => ipcRenderer.on('peer', (_e, m) => cb(m)),
});
