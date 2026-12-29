const {contextBridge, ipcRenderer} = require('electron')
contextBridge.exposeInMainWorld('pet', {
  state: f => ipcRenderer.on('state', (_, s) => f(s)),
  key: f => ipcRenderer.on('key', (_, k) => f(k)),
  pick: c => ipcRenderer.send('pick', c), picked: f => ipcRenderer.on('picked', (_, c) => f(c)), mixer: () => ipcRenderer.send('mixer'),
  grab: () => ipcRenderer.send('grab'), drop: () => ipcRenderer.send('drop'), menu: () => ipcRenderer.send('menu'),
})
