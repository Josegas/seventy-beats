// Main process: opens the window and owns the camera.
const { app, BrowserWindow, Menu, ipcMain, session } = require('electron');
const path = require('node:path');
const { PulseCamera } = require('./camera');
const { readKey } = require('./key');
const { lastSession, NOTES } = require('./sessions');

const windowed = process.argv.includes('--windowed');
let win = null;

const camera = new PulseCamera(message => {
  if (win && !win.isDestroyed()) win.webContents.send({ picture: 'camera:picture', colors: 'camera:colors' }[message.type] ?? 'camera:numbers', message);
});

function openWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 810,
    useContentSize: true,
    fullscreen: !windowed,
    backgroundColor: '#030001',
    title: 'Seventy Beats',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      autoplayPolicy: 'no-user-gesture-required',
      backgroundThrottling: false,
    },
  });
  win.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.isAutoRepeat || input.control || input.alt || input.meta) return;
    if (input.key.toLowerCase() === 'f') { win.setFullScreen(!win.isFullScreen()); event.preventDefault(); }
  });
  // The page is local. Nothing may open or load another one, and the page itself never gets the camera.
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.on('render-process-gone', () => camera.stop());
  win.loadFile(path.join(__dirname, 'renderer', 'index.html'));
}

const fromOurPage = event => event.senderFrame === win?.webContents.mainFrame;
ipcMain.handle('camera:start', event => fromOurPage(event) ? camera.start(readKey()) : { ok: false });
ipcMain.handle('camera:stop', (event, score) => {
  if (!fromOurPage(event)) return;
  const number = name => Number.isFinite(score?.[name]) ? score[name] : null;
  if (score) camera.setScore({ pushes: number('pushes'), onTime: number('onTime'), medianMs: number('medianMs'), followed: number('followed'), unchecked: number('unchecked') });
  return camera.stop();
});
ipcMain.on('camera:push', (event, t, locked) => { if (fromOurPage(event) && Number.isFinite(t)) camera.addPush(t, !!locked); });
ipcMain.on('camera:note', (event, t, kind) => { if (fromOurPage(event) && Number.isFinite(t) && NOTES.includes(kind)) camera.addNote(t, kind); });
ipcMain.on('camera:round', (event, t, seconds, right, difference, byEar) => { if (fromOurPage(event) && [t, seconds, difference].every(Number.isFinite)) camera.addRound(t, seconds, !!right, difference, !!byEar); });
ipcMain.on('camera:glow', (event, ...glow) => { if (fromOurPage(event) && glow.length === 6 && glow.every(Number.isFinite)) camera.setGlow(...glow); });
ipcMain.on('camera:look', (event, on, measure) => { if (fromOurPage(event)) { camera.looking = !!on; camera.measuring = !!measure; } });
ipcMain.handle('sessions:last', event => fromOurPage(event) ? lastSession() : null);

app.whenReady().then(() => {
  Menu.setApplicationMenu(null);
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, answer) => answer(false));
  openWindow();
});
app.on('window-all-closed', () => app.quit());

// Always turn the camera off and give its settings back before leaving.
let closed = false;
app.on('before-quit', event => {
  if (closed) return;
  event.preventDefault();
  camera.stop().finally(() => { closed = true; app.quit(); });
});
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => app.quit());
