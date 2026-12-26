// Three states: ask for permission, ride with a simulated heart, or read the camera live.
// A simulated beat and a camera reading are never shown together, and each state carries its own label.
import { createScene, HeartMotion } from './scene.js';
import { HeartSound } from './sound.js';
import { LiveReading, drawWave } from './live.js';
import { VALIDATION, problem } from './words.js';

const $ = id => document.getElementById(id);
const scene = createScene({ width: 1440, height: 810, parent: $('stage') }); // 1.17 megapixels, scaled by CSS
const motion = new HeartMotion();
const sound = new HeartSound();
const live = new LiveReading();
const start = performance.now();
const clock = () => (performance.now() - start) / 1000;
const epoch = () => (performance.timeOrigin + performance.now()) / 1000;

// ---------- modes
const MODES = {
  ask: { label: '', leave: '', keys: '' },
  simulated: { label: 'SIMULATED', leave: 'Back', keys: 'Space: one beat  ·  1: 70 per minute  ·  2: 105 per minute  ·  0: stop the heart  ·  D: numbers  ·  F: full screen  ·  Esc: quit' },
  live: { label: 'LIVE', leave: 'Turn camera off', keys: 'D: numbers  ·  F: full screen  ·  Esc: quit' },
};
let mode = 'ask';
function setMode(name, trouble = '') {
  mode = name;
  document.body.classList.remove(...Object.keys(MODES));
  document.body.classList.add(name);
  $('mode').textContent = MODES[name].label;
  $('leave').textContent = MODES[name].leave;
  $('keys').textContent = MODES[name].keys;
  $('problem').textContent = trouble;
  $('problem').hidden = !trouble;
  setRate(0);
  first = null; last = -Infinity;
  setCaption('');
  wake();
}

$('simulate').addEventListener('click', () => { $('simulate').blur(); setMode('simulated'); });
$('turn-on').addEventListener('click', async () => {
  const button = $('turn-on');
  button.disabled = $('simulate').disabled = true;
  button.textContent = 'Turning on…';
  live.clear(epoch());
  const answer = await window.camera.start().catch(() => ({ ok: false }));
  button.disabled = $('simulate').disabled = false;
  button.textContent = 'Turn on my camera';
  button.blur();
  if (answer.ok) setMode('live'); else setMode('ask', problem(answer.reason));
});
$('leave').addEventListener('click', async () => {
  $('leave').blur();
  if (mode === 'live') {
    $('leave').textContent = 'Turning off…';
    await window.camera.stop();
  }
  setMode('ask');
});
window.camera.onNumbers(message => {
  if (message.type === 'stopped') setMode('ask', problem(message.reason));
  else live.take(message, epoch());
});

// ---------- simulated heart
let bpm = 0, next = Infinity, first = null, last = -Infinity, spedUpAt = -Infinity;

function beat(t) {
  sound.beat(t - last < 1.5 ? t - last : undefined);
  motion.b.push({ t, f: 1 });
  while (motion.b.length > 8) motion.b.shift(); // older beats no longer move anything
  if (t - last > 6) first = t;                  // the heart comes back after a long silence
  last = t;
}

function setRate(value) {
  const t = clock();
  if (value > bpm && bpm > 0) spedUpAt = t;
  if (value < bpm) spedUpAt = -Infinity;
  if (!value) next = Infinity;
  else if (!bpm) next = t;
  else next = Math.min(next, last + 60 / value);
  bpm = value;
}

// ---------- text on screen
function simulatedCaption(t) {
  if (t - last > 6) return 'Finding your heart…';
  if (t - first < 3) return '';
  if (t - spedUpAt < 7) return 'The heart speeds up. So do you.';
  return t - first < 10 ? 'Every beat pushes you.' : '';
}
// Step 2 shows only the reading. The scene stays quiet until the beat clock joins it in Step 3.
function liveCaption(now) {
  const words = VALIDATION[live.code]?.[1];
  if (words && now - live.codeAt > 1) return words;
  return live.fresh(now) ? `Your pulse: ${live.rate.v.toFixed(0)} per minute.` : 'Finding your heart…';
}
let shown = '';
function setCaption(text) {
  if (text === shown) return;
  shown = text;
  $('caption').classList.toggle('on', !!text);
  if (text) $('caption').textContent = text; // empty text fades out with its old words
}

// ---------- keys
let idleTimer;
function wake() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => document.body.classList.toggle('idle', mode !== 'ask'), 5000);
}
addEventListener('mousemove', wake);
addEventListener('keydown', e => {
  if (e.repeat || e.ctrlKey || e.altKey || e.metaKey || mode === 'ask') return;
  if (e.key.toLowerCase() === 'd') { $('panel').hidden = !$('panel').hidden; panelAt = 0; }
  if (mode !== 'simulated' || e.target.closest?.('button')) return;
  if (e.code === 'Space') { e.preventDefault(); beat(clock()); if (bpm) next = last + 60 / bpm; }
  else if (e.key === '1') setRate(70);
  else if (e.key === '2') setRate(105);
  else if (e.key === '0') setRate(0);
});

// ---------- numbers panel (key D)
const gl = scene.r.getContext(), info = gl.getExtension('WEBGL_debug_renderer_info');
const card = info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : 'unknown';
const frames = [];
function stats() {
  const gaps = frames.slice(1).map((t, i) => t - frames[i]).sort((a, b) => a - b);
  if (!gaps.length) return null;
  return { fps: 1000 * gaps.length / (frames.at(-1) - frames[0]), slow: gaps[Math.floor(.95 * (gaps.length - 1))], worst: gaps.at(-1) };
}
const show = (value, digits, unit = '') => value === null || value === undefined ? '–' : value.toFixed(digits) + unit;
let panelAt = 0;
function updatePanel(now) {
  if ($('panel').hidden || mode === 'ask' || now - panelAt < 250) return;
  panelAt = now;
  const s = stats(), lines = [`scene       ${show(s?.fps, 0)} frames per second, 95% under ${show(s?.slow, 1, ' ms')}`];
  if (mode === 'simulated') lines.push(`heart       ${bpm || 'no'} beats per minute (simulated)`);
  else {
    const e = epoch();
    lines.push(
      `camera      ${show(live.fps, 1)} frames per second`,
      `check       ${live.code ?? '–'} ${VALIDATION[live.code]?.[0] ?? ''}`,
      `pulse       ${show(live.rate?.v, 0)} per minute${live.rate && !live.fresh(e) ? ' (old)' : ''}`,
      `confidence  ${show(live.rate?.confidence, 0)} of 100${live.rate?.stable ? ', stable' : ''}`,
      `first pulse ${live.firstPulse === null ? `waiting, ${(e - live.started).toFixed(0)} s` : `after ${live.firstPulse.toFixed(1)} s`}`,
      `wave        ${show(live.delay, 2)} s late`);
    drawWave($('wave'), live.wave);
  }
  lines.push(`card        ${card.match(/NVIDIA GeForce[^/(]*|Intel[^,(]*|AMD[^,(]*|Apple[^,(]*/)?.[0].trim() ?? card}`);
  $('numbers').textContent = lines.join('\n');
}

// At most 72 frames per second: every second refresh of a 144 Hz screen. Even steps look smoother
// than a faster, uneven rate, and the camera needs the spare power.
let drawnAt = -Infinity;
function frame(now) {
  requestAnimationFrame(frame);
  if (now - drawnAt < 12.5) return;
  drawnAt = now;
  frames.push(now);
  while (frames[0] < now - 5000) frames.shift();
  const t = clock();
  if (mode === 'simulated' && t >= next) { beat(t); next = Math.max(next + 60 / bpm, t); }
  scene.draw(motion.state(t));
  sound.flow(motion.v(t));
  if (mode === 'simulated') setCaption(simulatedCaption(t));
  if (mode === 'live') setCaption(liveCaption(epoch()));
  updatePanel(now);
}
setMode('ask');
requestAnimationFrame(frame);

window.heart = { stats, card, live }; // read by the checks
