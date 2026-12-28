const {contextBridge, ipcRenderer} = require('electron')
contextBridge.exposeInMainWorld('pet', {
  state: f => ipcRenderer.on('state', (_, s) => f(s)),
  grab: () => ipcRenderer.send('grab'), drop: () => ipcRenderer.send('drop'), menu: () => ipcRenderer.send('menu'),
})
