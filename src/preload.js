// The only bridge between the window and the camera. It carries numbers, never images.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('camera', {
  start: () => ipcRenderer.invoke('camera:start'),
  stop: score => ipcRenderer.invoke('camera:stop', score),
  pushed: (t, locked) => ipcRenderer.send('camera:push', t, locked),
  note: (t, kind) => ipcRenderer.send('camera:note', t, kind),
  lastSession: () => ipcRenderer.invoke('sessions:last'),
  onNumbers: listener => { ipcRenderer.on('camera:numbers', (_event, message) => listener(message)); },
});
