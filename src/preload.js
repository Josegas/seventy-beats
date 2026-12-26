// The only bridge between the window and the camera. It carries numbers, never images.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('camera', {
  start: () => ipcRenderer.invoke('camera:start'),
  stop: () => ipcRenderer.invoke('camera:stop'),
  onNumbers: listener => { ipcRenderer.on('camera:numbers', (_event, message) => listener(message)); },
});
