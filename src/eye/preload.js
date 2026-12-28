// The only bridge between the camera and the app. Frames go out, and nothing comes in.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('eye', {
  frame: (stamp, width, height, pixels) => ipcRenderer.send('eye:frame', stamp, width, height, pixels),
  ended: name => ipcRenderer.send('eye:ended', name),
});
