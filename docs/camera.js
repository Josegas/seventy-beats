// The web page's side of the camera. It stands in for the app's bridge (src/preload.js), and offers two things:
// your own heart, read in this tab by a small reader (reader.js, not SmartSpectra), and one real ride saved as numbers.
// Nothing leaves the tab. The page's own rules (connect-src 'none') do not let it connect to anything.
import ride from './real-ride.js';
import { Reader, COLUMNS, ROWS, SLOWEST } from './reader.js';
import { Sight, RING } from './sight.js';
import { Exposure, TOO_HOT } from './exposure.js';

const WIDTH = 320, HEIGHT = 240, SIDE = WIDTH / COLUMNS, FINE = 4; // the glow uses 80 by 60 parts, half the side of the reader's
const OK = 0, NO_FACE = 1, DARK = 5, BRIGHT = 6, ADJUSTING = 10, SLOW = 11, MOVING = 12, FAR = 14; // the same codes as SmartSpectra (see words.js)
const tell = { numbers() {}, colors() {}, picture() {} };
const canvas = Object.assign(document.createElement('canvas'), { width: WIDTH, height: HEIGHT }), draw = canvas.getContext('2d', { willReadFrequently: true });
const reader = new Reader(), sight = new Sight(), video = Object.assign(document.createElement('video'), { muted: true, playsInline: true });
let stream = null, exposure = null, looking = false, measuring = false, code = null, shown = 0, told = 0, times = [], places = [], met = false;

function onFrame(t, picture, w, h) {
  // The middle of the picture, as 4 by 3
  const wide = Math.min(w, h * 4 / 3), high = wide * 3 / 4;
  if (!w) return;
  draw.drawImage(picture, (w - wide) / 2, (h - high) / 2, wide, high, 0, 0, WIDTH, HEIGHT);
  const { data } = draw.getImageData(0, 0, WIDTH, HEIGHT), cells = new Float32Array(COLUMNS * ROWS * 3), many = SIDE * SIDE;
  const across = WIDTH / FINE, red = new Float32Array(across * HEIGHT / FINE), green = new Float32Array(red.length);
  for (let y = 0, at = 0; y < HEIGHT; y++) for (let x = 0; x < WIDTH; x++, at += 4) {
    const cell = 3 * (Math.floor(y / SIDE) * COLUMNS + Math.floor(x / SIDE)), part = Math.floor(y / FINE) * across + Math.floor(x / FINE);
    cells[cell] += data[at] / many; cells[cell + 1] += data[at + 1] / many; cells[cell + 2] += data[at + 2] / many;
    red[part] += data[at]; green[part] += data[at + 1];
  }
  if (looking && t - shown > 1 / 16) { shown = t; tell.picture({ t, width: WIDTH, height: HEIGHT, pixels: data }); }
  if (measuring) tell.colors({ t, cells: green.map((g, i) => Math.log((g + FINE * FINE) / (red[i] + FINE * FINE))) });

  times.push(t); while (times[0] < t - 2) times.shift();
  if (t - told > .25) {
    told = t;
    const face = sight.look(t, data, WIDTH, HEIGHT), fps = times.length > 9 ? (times.length - 1) / (t - times[0]) : null;
    met ||= !!face;
    // Only while there is no pulse: a change of light in the middle of a good reading would break it
    const adjusting = !reader.found && exposure.tend(t, sight), now = adjusting ? ADJUSTING : trouble(t, face, fps);
    if (adjusting) reader.clear();
    tell.numbers({ type: 'camera', fps, light: sight.light, detail: `face ${face ? `${face.size.toFixed(2)} at ${face.x.toFixed(2)} ${face.y.toFixed(2)}` : 'not found'}, light ${sight.light?.toFixed(0)}, burned ${(100 * sight.burned).toFixed(0)}%, exposure ${exposure.time ?? 'automatic'}, ${reader.skin} parts, halves agree ${reader.agree.toFixed(2)}` });
    if (now !== code) tell.numbers({ type: 'validation', code: code = now });
    if (face) tell.numbers({ type: 'face', ...face }); else if (!met) tell.numbers({ type: 'face', ...RING });
  }
  const read = reader.add(t, cells, sight.face ?? (met ? null : RING)); // a face that the finder never sees can still sit inside the ring
  if (read) tell.numbers({ type: 'pulse', ...read });
}
// The one thing that is wrong right now, as a code
function trouble(t, face, fps) {
  places.push({ t, ...face }); while (places[0].t < t - 1) places.shift();
  const before = places.find(p => p.size), { light, burned } = sight;
  if (reader.found && !met) return OK;
  if (light < 28) return DARK;
  if (burned > TOO_HOT && !reader.found) return BRIGHT;
  if (!face) return NO_FACE;
  if (face.size < .16) return FAR;
  if (fps !== null && fps < SLOWEST) return SLOW;
  if (Math.hypot((face.x - before.x) * 4 / 3, face.y - before.y) > .3 * face.size) return MOVING;
  return OK;
}
// Every picture of the camera. Drawing the scene can take longer than one picture, so where the browser can, they wait in
// a line and none is lost. Other browsers give the newest one each time the page is drawn.
async function watch(mine) {
  const epoch = at => Date.now() / 1000 - (performance.now() - at) / 1000;
  if (window.MediaStreamTrackProcessor) {
    const line = new MediaStreamTrackProcessor({ track: mine.getVideoTracks()[0], maxBufferSize: 20 }).readable.getReader();
    let gap = Infinity; // between the camera's clock and this one: the shortest is the picture that waited the least
    while (stream === mine) {
      const { value: picture, done } = await line.read();
      if (done) return;
      const stamp = picture.timestamp / 1e6;
      gap = Math.min(gap, Date.now() / 1000 - stamp);
      if (stream === mine) onFrame(stamp + gap, picture, picture.displayWidth, picture.displayHeight);
      picture.close();
    }
    line.cancel();
    return;
  }
  video.srcObject = mine;
  await video.play();
  const step = (now, picture) => { if (stream !== mine) return; onFrame(epoch(picture?.captureTime ?? now), video, video.videoWidth, video.videoHeight); again(); };
  const again = () => video.requestVideoFrameCallback ? video.requestVideoFrameCallback(step) : setTimeout(() => step(performance.now()), 33);
  again();
}
async function off() {
  const tracks = stream?.getTracks() ?? [], light = exposure;
  stream = exposure = null; video.srcObject = null; reader.clear(); sight.clear(); times = []; places = []; met = false;
  await Promise.race([light?.give(), new Promise(done => setTimeout(done, 500))]); // back to automatic, as the next program expects
  for (const track of tracks) { track.onended = null; track.stop(); }
  return tracks.every(track => track.readyState === 'ended');
}

window.camera = {
  web: true,
  async start() {
    if (!navigator.mediaDevices?.getUserMedia) return { ok: false, reason: 'no-camera' };
    try {
      await off();
      stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 } } });
    } catch (error) {
      await off();
      return { ok: false, reason: { NotAllowedError: 'page-not-allowed', NotFoundError: 'no-camera', OverconstrainedError: 'no-camera' }[error.name] ?? 7 };
    }
    code = null; shown = told = 0;
    const mine = stream, [track] = mine.getVideoTracks(), stopped = async () => { if (stream === mine) tell.numbers({ type: 'stopped', off: await off(), reason: 7 }); };
    exposure = new Exposure(track);
    track.onended = stopped;
    watch(mine).catch(stopped);
    return { ok: true };
  },
  stop: async () => ({ off: await off() }),
  look(on, measure) { looking = on; measuring = on && measure; },
  onNumbers(listener) { tell.numbers = listener; }, onColors(listener) { tell.colors = listener; }, onPicture(listener) { tell.picture = listener; },
  pushed() {}, note() {}, round() {}, breath() {}, glow() {}, // the page saves nothing
  lastSession: async () => ride,
};

addEventListener('pagehide', () => exposure?.give());
addEventListener('keydown', e => {
  if (e.key.toLowerCase() !== 'f' || e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
  if (document.fullscreenElement) document.exitFullscreen(); else document.documentElement.requestFullscreen?.();
});

if (!document.createElement('canvas').getContext('webgl2')) {
  const problem = document.getElementById('problem');
  problem.textContent = 'This browser cannot draw the scene (it needs WebGL 2). Try another browser, or a computer.';
  problem.hidden = false;
}
