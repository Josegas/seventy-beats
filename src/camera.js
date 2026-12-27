// The camera lives here, in the main process. The window gets numbers, and a small picture only while it shows one.
const { execFile } = require('node:child_process');
const path = require('node:path');
const { promisify } = require('node:util');
const { SmartSpectraSDK, CameraSelection, MetricType, SmartSpectraErrorCode } = require('@smartspectra/node-sdk');
// The root decodeMetrics can return raw bytes. This one always decodes.
const { decodeMetrics } = require('@smartspectra/node-sdk/messages');
const { Recording } = require('./sessions');

const run = promisify(execFile);
const seconds = timestamp => Number(String(timestamp)) / 1e6; // epoch microseconds, as Long or text
const reading = m => ({ t: seconds(m.timestamp), v: m.value, confidence: m.confidence, stable: !!m.stable });
// True when the promise finished well and in time
const finished = (promise, ms) => Promise.race([
  promise.then(() => true, error => { console.error(`SmartSpectra did not close cleanly: ${error.message}`); return false; }),
  new Promise(done => setTimeout(done, ms, false)),
]);

// ---------- Linux camera settings
// The SDK changes settings such as exposure and does not give them back, so the next session can be almost black.
// Webcams may also slow down in dim light to brighten the image, and the SDK needs a steady 30 frames per second.
const AUTO = { auto_exposure: 3, exposure_auto: 3, white_balance_automatic: 1, white_balance_temperature_auto: 1 };
const SLOW_IN_DIM_LIGHT = ['exposure_dynamic_framerate', 'exposure_auto_priority'];

async function readControls(device) {
  const { stdout } = await run('v4l2-ctl', ['-d', device, '--list-ctrls'], { timeout: 3000 });
  // Inactive ones are left out: the camera is choosing those values by itself
  return Object.fromEntries([...stdout.matchAll(/^\s*(\w+) 0x\w+ .*?\bvalue=(-?\d+)(?!.*\binactive\b)/gm)].map(m => [m[1], Number(m[2])]));
}
async function setControls(device, wanted) {
  for (const [name, value] of Object.entries(wanted)) {
    await run('v4l2-ctl', ['-d', device, '-c', `${name}=${value}`], { timeout: 3000 }).catch(() => {});
  }
}
// Returns a function that puts the camera back as it was, always with automatic exposure.
async function prepareControls(device) {
  if (process.platform !== 'linux') return async () => {};
  let found;
  try { found = await readControls(device); } catch { return async () => {}; } // v4l2-ctl is optional
  const auto = Object.fromEntries(Object.entries(AUTO).filter(([name]) => name in found));
  const slow = SLOW_IN_DIM_LIGHT.filter(name => name in found);
  await setControls(device, { ...auto, ...Object.fromEntries(slow.map(name => [name, 0])) });
  return async () => {
    await setControls(device, auto);
    const now = await readControls(device).catch(() => ({})), before = Object.entries({ ...found, ...auto });
    await setControls(device, Object.fromEntries(before.filter(([name, value]) => name in now && now[name] !== value)));
  };
}

// ---------- the picture people use to place themselves
// For each PixelFormat: where red, green and blue are in a pixel, and how many bytes to the next one.
// The last three start with brightness, so they give a gray picture.
const PIXELS = [[0, 1, 2, 3], [2, 1, 0, 3], [0, 1, 2, 4], [2, 1, 0, 4], [0, 0, 0, 1], [0, 0, 0, 1], [0, 0, 0, 2]];
// A copy of one camera frame, about 320 pixels wide.
function smallPicture(frame, width, height, stride, format) {
  const [r, g, b, size] = PIXELS[format], step = Math.max(1, Math.round(width / 320));
  const w = Math.floor(width / step), h = Math.floor(height / step), pixels = new Uint8ClampedArray(w * h * 4).fill(255);
  for (let y = 0, to = 0; y < h; y++) {
    for (let x = 0, from = y * step * stride; x < w; x++, from += step * size, to += 4) {
      pixels[to] = frame[from + r]; pixels[to + 1] = frame[from + g]; pixels[to + 2] = frame[from + b];
    }
  }
  return { type: 'picture', width: w, height: h, pixels };
}
// For the glow of your blood: how green each of 80 by 60 parts of the picture is compared with red, as a logarithm.
// It averages every pixel, because the change is much smaller than the noise of one. null for a gray picture.
const COLUMNS = 80, ROWS = 60;
function colorParts(frame, width, height, stride, format) {
  const [r, g, b, size] = PIXELS[format], w = Math.floor(width / COLUMNS), h = Math.floor(height / ROWS);
  if (r === b || !w || !h) return null;
  const cells = new Float32Array(COLUMNS * ROWS), many = w * h;
  for (let row = 0, i = 0; row < ROWS; row++) for (let column = 0; column < COLUMNS; column++, i++) {
    let red = 0, green = 0;
    for (let y = row * h; y < (row + 1) * h; y++) {
      for (let at = y * stride + column * w * size, end = at + w * size; at < end; at += size) { red += frame[at + r]; green += frame[at + g]; }
    }
    cells[i] = Math.log((green + many) / (red + many));
  }
  return cells;
}

// ---------- one camera session at a time
class PulseCamera {
  constructor(send, folder) { this.send = send; this.folder = folder; this.sdk = null; this.looking = false; this.measuring = false; this.busy = Promise.resolve(); }

  start(apiKey) { return this.queue(() => this.open(apiKey)); }
  stop() { return this.queue(() => this.close()); }
  // The window decides when to push and how well it did. Both are saved with the session.
  addPush(t, locked) { if (this.sdk) this.session.recording.addPush(t, locked); }
  addNote(t, kind) { if (this.sdk) this.session.recording.addNote(t, kind); }
  addRound(...round) { if (this.sdk) this.session.recording.addRound(...round); }
  setGlow(...glow) { if (this.sdk) this.session.recording.glow = glow; }
  setScore(score) { if (this.sdk) this.session.recording.score = score; }
  queue(job) { return this.busy = this.busy.then(job, job); }

  async open(apiKey) {
    if (this.sdk) return { ok: true };
    if (!apiKey) return { ok: false, reason: 'no-key' };
    let device;
    try { device = SmartSpectraSDK.availableCameras()[0]; } catch { /* treated as no camera */ }
    if (!device) return { ok: false, reason: 'no-camera' };
    this.restore = await prepareControls(device.id);

    const begin = Date.now() / 1000;
    const s = this.session = { start: begin, recording: new Recording(begin), frames: [], count: 0, dropped: 0, code: null, firstPulse: null, delays: [], rate: null };
    const sdk = this.sdk = new SmartSpectraSDK({
      apiKey,
      requestedMetrics: [MetricType.PULSE_RATE, MetricType.ARTERIAL_PRESSURE_TRACE],
      enableTelemetry: false,
    });
    sdk.on('metrics', buffer => this.onMetrics(s, buffer));
    sdk.on('validationStatus', code => {
      if (code === s.code) return; // the SDK repeats it on every frame
      s.code = code;
      s.recording.addCheck(Date.now() / 1000, code);
      this.send({ type: 'validation', code });
    });
    // used is false when the computer was too busy to read that frame
    sdk.on('frameSentThrough', used => { s.count++; if (!used) s.dropped++; s.frames.push(performance.now()); });
    // The picture is copied only while the window shows it, 15 times per second. It is never saved.
    // Until the first pulse, the average colors of its parts go with it, on every frame.
    let shownAt = -Infinity;
    sdk.on('videoOutput', (...frame) => {
      if (!this.looking || sdk !== this.sdk) return;
      const now = performance.now(), date = Date.now() / 1000, stamp = seconds(frame[5]), t = Math.abs(stamp - date) < 5 ? stamp : date;
      if (this.measuring) { const cells = colorParts(...frame); if (cells) this.send({ type: 'colors', t, cells }); }
      if (now - shownAt < 60) return;
      shownAt = now;
      this.send({ ...smallPicture(...frame), t });
    });
    sdk.on('error', (code, message) => this.fail(sdk, code, message));
    try {
      sdk.useCamera(CameraSelection.byId(device.id), { width: 640, height: 480, fps: 30 });
      sdk.start();
    } catch (error) {
      console.error(`SmartSpectra did not start: code ${error.code}, ${error.message}`);
      await this.close();
      return { ok: false, reason: error.code ?? SmartSpectraErrorCode.kProcessingFailed };
    }
    this.timer = setInterval(() => {
      const now = performance.now();
      while (s.frames.length && s.frames[0] < now - 3000) s.frames.shift();
      const fps = s.frames.length > 1 ? 1000 * (s.frames.length - 1) / (s.frames.at(-1) - s.frames[0]) : null;
      if (fps !== null) s.recording.addFps(Date.now() / 1000, fps);
      this.send({ type: 'camera', fps });
    }, 500);
    return { ok: true };
  }

  onMetrics(s, buffer) {
    const cardio = decodeMetrics(buffer).cardio, now = Date.now() / 1000;
    const rate = (cardio?.pulseRate ?? []).map(reading), wave = (cardio?.arterialPressureTrace ?? []).map(reading);
    if (!rate.length && !wave.length) return;
    if (rate.length) { s.firstPulse ??= now - s.start; s.rate = rate.at(-1); }
    if (wave.length) { s.delays.push(now - wave.at(-1).t); if (s.delays.length > 2000) s.delays.shift(); }
    s.recording.addPulse(now, rate, wave);
    this.send({ type: 'pulse', now, rate, wave });
  }

  fail(sdk, code, message) {
    if (sdk !== this.sdk) return;
    console.error(`SmartSpectra stopped: code ${code}, ${message}`);
    this.stop().then(({ off }) => this.send({ type: 'stopped', reason: code, off }));
  }

  async close() {
    const sdk = this.sdk;
    if (!sdk) return { off: true };
    this.sdk = null;
    clearInterval(this.timer);
    // Destroy runs even when stop fails, so a problem there cannot leave the camera on
    await finished(sdk.stopAsync(), 4000);
    const off = await finished(sdk.destroy(), 4000);
    await this.restore?.();
    this.report();
    return { off };
  }

  // One line of numbers for the terminal, to check a session without opening the panel.
  report() {
    const s = this.session, length = Date.now() / 1000 - s.start, delay = s.delays.toSorted((a, b) => a - b)[s.delays.length >> 1];
    console.log(`Camera session: ${length.toFixed(0)} s, ${(s.count / length).toFixed(1)} frames per second on average${s.dropped ? ` (${(100 * s.dropped / s.count).toFixed(0)}% not read)` : ''}, ` +
      (s.firstPulse === null ? 'no pulse found' : `first pulse after ${s.firstPulse.toFixed(1)} s, last pulse ${s.rate.v.toFixed(0)} (confidence ${s.rate.confidence.toFixed(0)})`) +
      (delay === undefined ? ', no wave' : `, wave ${delay.toFixed(1)} s late`));
    const score = s.recording.score;
    if (score) console.log(`Score: ${score.onTime} of ${score.pushes} pushes on time, typical distance ${score.medianMs ?? '–'} ms, ${score.followed} more only followed the rate`);
    try {
      const file = s.recording.save(this.folder);
      if (file) console.log(`Numbers saved in ${path.join('sessions', path.basename(file))}`);
    } catch (error) { console.error(`The session was not saved: ${error.message}`); }
  }
}

module.exports = { PulseCamera };
