// The camera lives here, in the main process. The window gets numbers, and a small picture only while it shows one.
const { execFile } = require('node:child_process');
const path = require('node:path');
const { promisify } = require('node:util');
const { SmartSpectraSDK, CameraSelection, MetricType, PixelFormat, SmartSpectraErrorCode } = require('@smartspectra/node-sdk');
// The root decodeMetrics can return raw bytes. This one always decodes.
const { decodeMetrics } = require('@smartspectra/node-sdk/messages');
const { Recording } = require('./sessions');
const { Framing, compose, WIDTH, HEIGHT } = require('./framing');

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
// steady: asks for the same speed in any light. restore: puts the camera back as it was, always with automatic exposure.
async function prepareControls(device) {
  if (process.platform !== 'linux') return null;
  let found;
  try { found = await readControls(device); } catch { return null; } // v4l2-ctl is optional
  const auto = Object.fromEntries(Object.entries(AUTO).filter(([name]) => name in found));
  const slow = SLOW_IN_DIM_LIGHT.filter(name => name in found);
  const steady = () => setControls(device, { ...auto, ...Object.fromEntries(slow.map(name => [name, 0])) });
  const restore = async () => {
    await setControls(device, auto);
    const now = await readControls(device).catch(() => ({})), before = Object.entries({ ...found, ...auto });
    await setControls(device, Object.fromEntries(before.filter(([name, value]) => name in now && now[name] !== value)));
  };
  await steady();
  return { steady, restore };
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

// How bright the face is, from 0 to 255. One number: no picture is kept. Without a known face, it looks where the outline is.
function faceLight(frame, width, height, stride, format, face) {
  const [r, g, b, size] = PIXELS[format], half = face ? .35 * face.size : .14 * height; let sum = 0, n = 0;
  const x0 = face ? face.x : width / 2, y0 = face ? face.y : .34 * height, inside = (v, end) => Math.min(end, Math.max(0, Math.round(v)));
  for (let y = inside(y0 - half, height); y < inside(y0 + half, height); y += 4) for (let x = inside(x0 - .7 * half, width); x < inside(x0 + .7 * half, width); x += 4, n++) {
    const at = y * stride + x * size;
    sum += .299 * frame[at + r] + .587 * frame[at + g] + .114 * frame[at + b];
  }
  return n ? sum / n : null;
}

// The camera's clock is not the computer's clock. The frame that arrived the fastest joins both.
class Moments {
  constructor() { this.gap = Infinity; this.last = -Infinity; }
  at(stamp, now) { this.gap = Math.min(this.gap, now - stamp); return this.last = Math.max(stamp + this.gap, this.last + .001); }
}
const SETTLE = 10; // the first frames only set that clock

// ---------- one camera session at a time
// eye: opens the camera in a hidden window, so each frame can be placed before SmartSpectra reads it. Without it, the SDK opens the camera.
class PulseCamera {
  constructor(send, folder, eye = null) { this.send = send; this.folder = folder; this.eye = eye; this.sdk = null; this.looking = false; this.measuring = false; this.busy = Promise.resolve(); }

  start(apiKey) { return this.queue(() => this.open(apiKey)); }
  stop() { return this.queue(() => this.close()); }
  // The window decides when to push and how well it did. Both are saved with the session.
  addPush(t, locked) { if (this.sdk) this.session.recording.addPush(t, locked); }
  addNote(t, kind) { if (this.sdk) this.session.recording.addNote(t, kind); }
  addRound(...round) { if (this.sdk) this.session.recording.addRound(...round); }
  addBreath(...round) { if (this.sdk) this.session.recording.addBreath(...round); }
  setGlow(...glow) { if (this.sdk) this.session.recording.glow = glow; }
  setScore(score) { if (this.sdk) this.session.recording.score = score; }
  queue(job) { return this.busy = this.busy.then(job, job); }

  async open(apiKey) {
    if (this.sdk) return { ok: true };
    if (!apiKey) return { ok: false, reason: 'no-key' };
    let device;
    try { device = SmartSpectraSDK.availableCameras()[0]; } catch { /* treated as no camera */ }
    if (!device && !this.eye) return { ok: false, reason: 'no-camera' };
    this.controls = device ? await prepareControls(device.id) : null;

    const begin = Date.now() / 1000;
    const s = this.session = { start: begin, recording: new Recording(begin), frames: [], count: 0, dropped: 0, code: null, firstPulse: null, delays: [], rate: null, light: null, framing: null, moments: new Moments(), arrived: 0, buffers: [], shownAt: -Infinity, litAt: -Infinity, facedAt: -Infinity };
    const sdk = this.sdk = new SmartSpectraSDK({
      apiKey,
      requestedMetrics: [MetricType.PULSE_RATE, MetricType.ARTERIAL_PRESSURE_TRACE, MetricType.CHEST_BREATHING, ...this.eye ? [MetricType.FACE_LANDMARKS] : []],
      enableTelemetry: false,
    });
    sdk.on('metrics', buffer => this.onMetrics(s, buffer));
    sdk.on('validationStatus', code => {
      if (code === s.code) return; // the SDK repeats it on every frame
      s.code = code;
      s.framing?.said(code, Date.now() / 1000);
      s.recording.addCheck(Date.now() / 1000, code);
      this.send({ type: 'validation', code });
    });
    // used is false when the computer was too busy to read that frame
    sdk.on('frameSentThrough', used => { s.count++; if (!used) s.dropped++; s.frames.push(performance.now()); });
    sdk.on('error', (code, message) => this.fail(sdk, code, message));
    try {
      if (this.eye) {
        const answer = await this.eye.open((...frame) => { if (sdk === this.sdk && s.running) this.place(s, sdk, ...frame); }, reason => this.fail(sdk, reason, 'the camera stopped'));
        if (!answer.ok) throw Object.assign(new Error('no picture from the camera'), { code: answer.reason });
        await this.controls?.steady(); // opening the camera in a window lets it slow down again
        sdk.useCustomInput();
      } else {
        sdk.on('videoOutput', (...frame) => {
          const date = Date.now() / 1000, stamp = seconds(frame[5]);
          if (sdk !== this.sdk) return;
          this.measureLight(s, frame.slice(0, 5));
          this.look(s, frame.slice(0, 5), Math.abs(stamp - date) < 5 ? stamp : date);
        });
        sdk.useCamera(CameraSelection.byId(device.id), { width: 640, height: 480, fps: 30 });
      }
      sdk.start();
      s.running = true;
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
      if (s.light !== null) s.recording.addLight(Date.now() / 1000, s.light);
      this.send({ type: 'camera', fps, light: s.light });
    }, 500);
    return { ok: true };
  }

  // One frame of the camera: placed where SmartSpectra wants the face, and sent to it
  place(s, sdk, stamp, width, height, pixels) {
    const now = Date.now() / 1000, t = s.moments.at(stamp, now);
    if (++s.arrived <= SETTLE) return;
    s.framing ??= new Framing(width, height);
    this.measureLight(s, [pixels, width, height, width * 4, PixelFormat.kRGBA]);
    const before = s.framing.view, view = s.framing.place(t, now);
    if (view !== before || s.arrived === SETTLE + 1) s.recording.addView(t, view);
    // A few frames take turns, because SmartSpectra may still be reading the one before
    const frame = s.buffers[s.arrived % 4] ??= Buffer.alloc(WIDTH * HEIGHT * 4);
    compose(pixels, width, height, view, frame);
    try { sdk.sendFrame(frame, WIDTH, HEIGHT, WIDTH * 4, PixelFormat.kRGBA, Math.round(t * 1e6)); } catch (error) { return this.fail(sdk, error.code, error.message); }
    this.look(s, [pixels, width, height, width * 4, PixelFormat.kRGBA], t);
  }

  measureLight(s, frame) {
    const now = performance.now();
    if (now - s.litAt < 450) return;
    s.litAt = now;
    s.light = faceLight(...frame, s.framing?.face);
  }

  // The picture is copied only while the window shows it, 15 times per second. It is never saved.
  // Until the first pulse, the average colors of its parts go with it, on every frame.
  look(s, frame, t) {
    const now = performance.now();
    if (!this.looking) return;
    if (this.measuring) { const cells = colorParts(...frame); if (cells) this.send({ type: 'colors', t, cells }); }
    if (now - s.shownAt < 60) return;
    s.shownAt = now;
    this.send({ ...smallPicture(...frame), t });
  }

  // Where the face is, as parts of the camera's picture. The window draws a ring around it
  onFace(s, landmarks) {
    for (const { value, timestamp } of landmarks) if (value?.length) s.framing.saw(value, seconds(timestamp));
    const now = performance.now(), { face, width, height } = s.framing;
    if (!face || !this.looking || now - s.facedAt < 90) return;
    s.facedAt = now;
    this.send({ type: 'face', x: face.x / width, y: face.y / height, size: face.size / height });
  }

  onMetrics(s, buffer) {
    const { cardio, breathing, face } = decodeMetrics(buffer), now = Date.now() / 1000;
    if (s.framing && face?.landmarks?.length) this.onFace(s, face.landmarks);
    const rate = (cardio?.pulseRate ?? []).map(reading), wave = (cardio?.arterialPressureTrace ?? []).map(reading);
    const chest = (breathing?.upperTrace ?? []).map(reading).map(m => ({ ...m, confidence: m.confidence ?? 0 })); // it has no confidence of its own
    if (!rate.length && !wave.length && !chest.length) return;
    if (rate.length) { s.firstPulse ??= now - s.start; s.rate = rate.at(-1); }
    if (wave.length) { s.delays.push(now - wave.at(-1).t); if (s.delays.length > 2000) s.delays.shift(); }
    s.recording.addPulse(now, rate, wave, chest);
    this.send({ type: 'pulse', now, rate, wave, chest });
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
    this.eye?.close(); // the camera goes off at once
    // Destroy runs even when stop fails, so a problem there cannot leave the camera on
    await finished(sdk.stopAsync(), 4000);
    const off = await finished(sdk.destroy(), 4000);
    await this.controls?.restore();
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
