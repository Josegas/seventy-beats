// The only bridge between the window and the camera. It carries numbers, and a small picture while the window shows one.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('camera', {
  start: () => ipcRenderer.invoke('camera:start'),
  stop: score => ipcRenderer.invoke('camera:stop', score),
  pushed: (t, locked) => ipcRenderer.send('camera:push', t, locked),
  note: (t, kind) => ipcRenderer.send('camera:note', t, kind),
  look: on => ipcRenderer.send('camera:look', on),
  lastSession: () => ipcRenderer.invoke('sessions:last'),
  onNumbers: listener => { ipcRenderer.on('camera:numbers', (_event, message) => listener(message)); },
  onPicture: listener => { ipcRenderer.on('camera:picture', (_event, picture) => listener(picture)); },
});
