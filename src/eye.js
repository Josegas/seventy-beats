// Opens the camera in a hidden window, so the app can place each frame before SmartSpectra reads it (see framing.js).
const { BrowserWindow, ipcMain, session } = require('electron');
const path = require('node:path');

const REASONS = { NotFoundError: 'no-camera', OverconstrainedError: 'no-camera', NotAllowedError: 'not-allowed' };
const PATIENCE = 20000; // ms. The first time, the system may ask the person if this app can use the camera

class Eye {
  constructor() {
    this.window = null;
    const mine = event => event.sender === this.window?.webContents;
    ipcMain.on('eye:frame', (event, stamp, width, height, pixels) => { if (mine(event)) { this.ready?.({ ok: true }); this.onFrame(stamp, width, height, pixels); } });
    ipcMain.on('eye:ended', (event, name) => { if (mine(event)) this.end(REASONS[name] ?? 7); });
  }

  // Resolves with the first frame, or with the reason why there is none
  open(onFrame, onEnd) {
    this.onFrame = onFrame; this.onEnd = onEnd;
    const alone = session.fromPartition('eye'); // apart from the app's window, which never gets the camera
    alone.setPermissionRequestHandler((contents, permission, answer, { mediaTypes }) => answer(permission === 'media' && !mediaTypes?.includes('audio')));
    this.window = new BrowserWindow({ show: false, title: 'Camera', webPreferences: { preload: path.join(__dirname, 'eye', 'preload.js'), session: alone, contextIsolation: true, nodeIntegration: false, sandbox: true, backgroundThrottling: false } });
    this.window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    this.window.webContents.on('will-navigate', event => event.preventDefault());
    this.window.webContents.on('render-process-gone', () => this.end(7));
    return new Promise(done => {
      const late = setTimeout(() => this.end(7), PATIENCE);
      this.ready = answer => { clearTimeout(late); this.ready = null; done(answer); };
      this.window.loadFile(path.join(__dirname, 'eye', 'index.html'));
    });
  }

  end(reason) {
    if (this.ready) { this.ready({ ok: false, reason }); this.close(); } else if (this.window) this.onEnd(reason);
  }

  // Closing the window turns the camera off
  close() {
    const window = this.window;
    this.window = null;
    if (window && !window.isDestroyed()) window.destroy();
  }
}

module.exports = { Eye };
