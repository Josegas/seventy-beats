// The only bridge between the window and the camera. It carries numbers, and a small picture while the window shows one.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('camera', {
  start: () => ipcRenderer.invoke('camera:start'),
  stop: score => ipcRenderer.invoke('camera:stop', score),
  pushed: (t, locked) => ipcRenderer.send('camera:push', t, locked),
  note: (t, kind) => ipcRenderer.send('camera:note', t, kind),
  round: (t, seconds, right, difference, byEar) => ipcRenderer.send('camera:round', t, seconds, right, difference, byEar),
  breath: (...numbers) => ipcRenderer.send('camera:breath', ...numbers),
  glow: (...numbers) => ipcRenderer.send('camera:glow', ...numbers),
  look: (on, measure) => ipcRenderer.send('camera:look', on, measure),
  lastSession: () => ipcRenderer.invoke('sessions:last'),
  hasKey: () => ipcRenderer.invoke('key:has'),
  saveKey: key => ipcRenderer.invoke('key:save', key),
  getKey: () => ipcRenderer.send('key:get'),
  typing: on => ipcRenderer.send('window:typing', on),
  onNumbers: listener => { ipcRenderer.on('camera:numbers', (_event, message) => listener(message)); },
  onColors: listener => { ipcRenderer.on('camera:colors', (_event, colors) => listener(colors)); },
  onPicture: listener => { ipcRenderer.on('camera:picture', (_event, picture) => listener(picture)); },
});
