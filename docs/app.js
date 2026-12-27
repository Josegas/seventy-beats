// Four states: ask for permission, ride live, replay a saved ride, or ride with a simulated heart.
// A simulated beat and a camera reading are never shown together, and each state carries its own label.
import { createScene, HeartMotion, QUALITY } from './scene.js';
import { HeartSound } from './sound.js';
import { Pace } from './pace.js';
import { Lap, BEATS, placeAt, lapWords, lapsWords } from './lap.js';
import { drawWave } from './live.js';
import { Ride, scoreWords, FINDING } from './ride.js';
import { Pulse, drawTrail } from './pulse.js';
import { NeckTest } from './neck-test.js';
import { Blood, drawGlow } from './blood.js';
import { findBeats } from './beat-clock.js';
import { TwoHearts, ROUNDS, askWords, answerWords, heartsWords } from './two-hearts.js';
import { Replay } from './replay.js';
import { VALIDATION, problem } from './words.js';

const $ = id => document.getElementById(id);
let scene;
try { scene = createScene({ width: innerWidth, height: innerHeight, parent: $('stage'), fastCard: !!window.camera.web }); } catch (error) {
  // Without this, the first screen would show buttons that do nothing
  $('problem').textContent = 'The scene could not start on this graphics card. Close other heavy programs and try again.';
  $('problem').hidden = false;
  throw error;
}
const motion = new HeartMotion();
const lap = new Lap();
const pulse = new Pulse();
const sound = new HeartSound();
const ride = new Ride();
const start = performance.now();
const clock = () => (performance.now() - start) / 1000;
const epoch = () => Date.now() / 1000; // same clock as the SDK. performance.now() stops while a laptop sleeps

// ---------- modes
const MODES = {
  ask: { label: '', leave: '', keys: '' },
  simulated: { label: 'SIMULATED', leave: 'Back', keys: 'Space: one beat  ·  1: 70 per minute  ·  2: 105 per minute  ·  0: stop the heart  ·  G: two hearts  ·  D: numbers  ·  F: full screen  ·  Esc: back' },
  live: { label: 'LIVE', leave: 'Turn camera off', keys: 'G: two hearts  ·  H: hear your heart or only feel it  ·  C: see yourself  ·  D: numbers  ·  F: full screen  ·  Esc: turn camera off' },
  replay: { label: 'REPLAY', leave: 'Back', keys: 'G: two hearts  ·  D: numbers  ·  F: full screen  ·  Esc: back' },
};
let mode = 'ask', replay = null, leaving = false, pulseAt = -Infinity;
// On the web page the saved ride belongs to someone else, so the words change from "your" to "their"
const whose = () => mode === 'simulated' ? 'The' : mode === 'replay' && window.camera.web ? 'Their' : 'Your';
const reword = text => whose() === 'Their' ? text.replace(/^Hold still\. /, '').replaceAll('your', 'their').replaceAll('Your', 'Their') : text;
function setMode(name, { trouble = '', result = '' } = {}) {
  mode = name;
  document.body.classList.remove(...Object.keys(MODES));
  document.body.classList.add(name);
  $('mode').textContent = MODES[name].label;
  $('leave').textContent = MODES[name].leave;
  $('keys').textContent = MODES[name].keys;
  $('problem').textContent = trouble;
  $('problem').hidden = !trouble;
  $('result').textContent = result;
  $('result').hidden = !result;
  if (name === 'ask') offerReplay();
  test = null;
  setBlind(false);
  view = null;
  setRate(0);
  first = null; last = -Infinity;
  motion.restart();
  hearts.clear(); game = 'lap'; gameNote = null;
  blood.clear(); entrance = null; entered = name !== 'live'; pictures = [];
  document.body.classList.remove('glow', 'dive', 'inside');
  lap.clear();
  pulse.clear();
  pulseAt = -Infinity;
  setCaption('');
  wake();
}

// ---------- the neck test (key B). Seeing or hearing the pushes would guide the person, so both go off.
let test = null;
function setBlind(on) { document.body.classList.toggle('blind', on); sound.mute(on); }
function updateTest(now) {
  if (!test) return;
  for (const note of test.tick(now, ride.riding(now))) window.camera.note(now, note);
  if (test.dark !== document.body.classList.contains('blind')) setBlind(test.dark);
  const [title, line] = test.words();
  if ($('blind').children[0].textContent !== title) { $('blind').children[0].textContent = title; $('blind').children[1].textContent = line; }
  $('left').value = test.left(now);
}
function testCaption(words) {
  if (test.phase === 'done') return 'Test done. Write down your three numbers, then press Esc.';
  return words === FINDING ? 'Two fingers on your neck, and hold still. The test starts by itself.' : words;
}

// ---------- two hearts: a stranger's heart joins, and the person finds their own
// 'lap': some rounds after the first lap, when you know how your heart beats. 'open', key G: rounds until you stop. 'off'
const hearts = new TwoHearts();
let game = 'lap', gameNote = null, wantedAt = null;
const heard = () => mode !== 'live'; // nobody can feel a saved or a simulated heart
// With the camera you hear your own heart too, because many people cannot find their pulse. Key H turns that sound off, to play by feel.
let byEar = true, roundByEar = true;
const audible = () => heard() || byEar;
const allByFeel = () => hearts.rounds.length > 0 && hearts.rounds.every(r => !r.byEar);
const wanted = () => !test && (game === 'open' || game === 'lap' && lap.times.length > 0 && hearts.rounds.length < ROUNDS);
const paceNow = () => mode === 'simulated' ? gap ?? .86 : ride.clock.period;
function pick(side) {
  const t = clock(), round = hearts.answer(side, t);
  if (!round) return;
  round.byEar = roundByEar;
  motion.glide(false, t);
  if (mode === 'live') window.camera.round(epoch(), round.seconds, round.right, round.difference, roundByEar);
  const { right, of } = hearts.score(), [title, line] = answerWords(round, heard());
  $('two-title').textContent = title; $('two-line').textContent = `${line} ${right} of ${of} so far.`;
}
function updateHearts(t, e) {
  const event = hearts.tick(t, mode === 'simulated' ? t - last < 2 : ride.riding(e) && ride.clock.proven);
  if (event === 'cancelled' || event === 'late') { motion.glide(false, t); gameNote = { t, words: event === 'late' ? 'No answer. The stranger left.' : 'The pulse was not clear enough. That round does not count.' }; }
  if (event === 'done' && game === 'lap' && hearts.rounds.length >= ROUNDS) gameNote = { t, words: heartsWords(hearts.score(), heard(), allByFeel()).trim(), long: true };
  document.body.classList.toggle('two', hearts.phase !== 'off');
  document.body.classList.toggle('told', hearts.phase === 'reveal');
  if (hearts.phase !== 'off' || !wanted()) wantedAt = null; else wantedAt ??= t;
}
function heartsCaption(t) {
  if (gameNote && t - gameNote.t < (gameNote.long ? 11 : 4)) return gameNote.words;
  if (wantedAt === null || hearts.rounds.length || t - lap.doneAt < 3.5) return '';
  return t - wantedAt > 15 ? 'Hold still. The game needs a clearer pulse.' : heard() ? 'Another heart is coming in. Listen to this one.' : byEar ? 'Another heart is coming in. Listen to yours.' : 'Another heart is coming in. Feel your pulse.';
}
$('two-picks').addEventListener('click', e => { const button = e.target.closest('button'); if (button) { button.blur(); pick(+button.value); } });

$('simulate').addEventListener('click', () => { $('simulate').blur(); sound.wake(); setMode('simulated'); setRate(70); });
$('turn-on').addEventListener('click', async () => {
  const button = $('turn-on');
  sound.wake();
  button.disabled = $('simulate').disabled = true;
  button.textContent = 'Turning on…';
  ride.clear(epoch());
  const answer = await window.camera.start().catch(() => ({ ok: false }));
  button.disabled = $('simulate').disabled = false;
  button.textContent = 'Turn on my camera';
  button.blur();
  if (answer.ok) setMode('live'); else setMode('ask', { trouble: problem(answer.reason) });
});
async function leave() {
  if (leaving || mode === 'ask') return;
  leaving = true;
  let trouble = '';
  const from = mode, score = ride.score(), result = from === 'simulated' ? '' : heartsWords(hearts.score(), heard(), allByFeel()) + reword(lapsWords(lap.times) + pulse.summary(whose()) + scoreWords(score));
  if (from === 'live') {
    $('leave').textContent = 'Turning off…';
    const { off } = await window.camera.stop(score).catch(() => ({ off: false }));
    if (!off) trouble = problem('still-on');
  }
  leaving = false;
  if (mode === from) setMode('ask', { trouble, result: from === 'replay' ? `Replay: ${result}` : result });
}
$('leave').addEventListener('click', () => { $('leave').blur(); leave(); });
window.camera.onNumbers(message => {
  if (message.type !== 'stopped') {
    if (mode === 'replay') return;
    ride.take(message, epoch());
    if (message.type === 'pulse' && message.wave.length && (!entered || entrance)) { blood.wave(message.wave); enter(); }
    return;
  }
  setMode('ask', { trouble: problem(message.off ? message.reason : 'still-on'), result: ride.clock.fired.length ? scoreWords(ride.score()) : '' });
});

// ---------- the person's own picture, to find a good place and good light
// Big while nothing pushes, small in the corner during the ride. The C key hides it or brings it back.
let view = null, looking = false, measuring = false;
function updateMirror(now) {
  const riding = ride.riding(now), blind = document.body.classList.contains('blind');
  const wanted = mode === 'live' && !leaving && !blind && (view ?? true);
  if (wanted !== looking || measuring !== !entered) { looking = wanted; measuring = !entered; window.camera.look(looking, measuring); }
  if (!looking) document.body.classList.remove('mirror');
  else document.body.classList.toggle('corner', riding && !entrance);
  document.body.classList.toggle('placed', ride.reading.code === 0);
  $('steady').value = ride.reading.steady(now);
}
function showPicture({ width, height, pixels }) {
  const canvas = $('mirror').firstElementChild;
  if (canvas.width !== width || canvas.height !== height) Object.assign(canvas, { width, height });
  canvas.getContext('2d').putImageData(new ImageData(pixels, width, height), 0, 0);
  document.body.classList.add('mirror'); // only once there is something to see
}
window.camera.onPicture(picture => {
  if (!looking) return;
  if (entered && !entrance) { pictures = []; showPicture(picture); return; }
  pictures.push(picture); // the entrance shows the moment that the wave is about, and the wave comes late
  while (pictures[0].t < picture.t - 4) pictures.shift();
  if (!entrance) showPicture(picture);
});

// ---------- the way in: your blood lights up on your own face, and the ride enters there
// It happens once, when the first pulse comes. What glows is measured (see blood.js), and it beats with the wave that
// the camera really saw, a moment later. When no skin stands out, there is no glow: only the way in.
const GLOW = 8, DIVE = 1.8; // seconds
const blood = new Blood();
let entrance = null, entered = true, pictures = [];
window.camera.onColors(({ t, cells }) => { if (!entered) blood.frame(t, cells); });
function enter() {
  if (entrance) { entrance.beats = findBeats(blood.points, ride.clock.period ?? .86); return; }
  if (!looking) { entered = true; return; }
  entered = true;
  const map = blood.learn(), tried = blood.tried;
  if (tried) window.camera.glow(+!!map, tried.strength, tried.chance, tried.parts, tried.percent, tried.late);
  entrance = { since: clock(), map, late: Math.max(1.4, ride.reading.delay + .3), beats: findBeats(blood.points, ride.clock.period ?? .86), heard: epoch() - 1.4, diving: false };
  $('mirror').style.transformOrigin = map ? `${100 * (1 - map.x)}% ${100 * map.y}%` : '50% 36%'; // the picture is a mirror
}
function updateEntrance(t, e) {
  if (!entrance) return;
  const { since, map, late } = entrance, glow = map ? GLOW : 0, seen = e - late;
  if (!looking || t - since > glow + DIVE) {
    entrance = null;
    ride.begin(e);
    document.body.classList.remove('glow', 'dive');
    document.body.classList.add('inside');
    setTimeout(() => document.body.classList.remove('inside'), 1200);
    return;
  }
  document.body.classList.toggle('glow', !!map && t - since < glow);
  document.body.classList.toggle('dive', t - since >= glow);
  const picture = pictures.findLast(p => p.t <= seen);
  if (picture) showPicture(picture);
  if (map) drawGlow($('glow'), map.glow, t - since < glow ? blood.level(seen) : 1); // full light on the way in
  const beat = entrance.beats.findLast(b => b <= seen + .12); // you hear the same beat that you see
  if (beat > entrance.heard) { entrance.heard = beat + .3; sound.beat(ride.clock.period ?? undefined); }
}
function entranceCaption(t) {
  const { since, map } = entrance;
  if (!map || t - since > GLOW) return 'Going in…';
  return t - since < 3.6 ? 'This is your own blood, seen by the camera.' : `Each heartbeat changes the color of your face by about ${Math.max(.1, map.percent).toFixed(1)}%. No eye can see that.`;
}

// ---------- replay of the last saved ride
async function offerReplay() { $('replay').hidden = !await window.camera.lastSession(); }
async function startReplay() {
  const saved = await window.camera.lastSession();
  if (!saved || mode !== 'ask' || $('turn-on').disabled) return;
  ride.clear(epoch());
  replay = new Replay(saved, epoch());
  setMode('replay');
}
$('replay').addEventListener('click', () => { $('replay').blur(); sound.wake(); startReplay(); });

// ---------- simulated heart
let bpm = 0, next = Infinity, first = null, last = -Infinity, gap = null;

function beat(t) {
  gap = t - last < 1.5 ? t - last : null;
  if (!hearts.choosing || audible()) sound.beat(gap ?? undefined, motion.lift, hearts.choosing);
  motion.beat(t);
  lap.push(t);
  if (t - last > 6) first = t;                  // the heart comes back after a long silence
  last = t;
  if ((hearts.phase !== 'off' || wanted()) && hearts.push(t, paceNow(), mode === 'simulated' || ride.clock.steady) === 'open') {
    motion.glide(true, t, paceNow());
    roundByEar = audible();
    [$('two-title').textContent, $('two-line').textContent] = askWords(heard(), byEar);
  }
}

function setRate(value) {
  const t = clock();
  if (!value) next = Infinity;
  else if (!bpm) next = t;
  else next = Math.min(next, last + 60 / value);
  bpm = value;
}

// ---------- text on screen
function simulatedCaption(t) {
  if (t - last > 3) return 'No heartbeat, no ride.';
  if (t - first < 3) return '';
  return t - first < 10 ? 'Every beat pushes you.' : '';
}
let place = null, placeSince = 0;
function updateLap(t) {
  const on = mode !== 'ask' && lap.pushes > 0, here = on ? placeAt(motion.lapAt(t)) : null;
  if (here !== place) {
    place = here; placeSince = t;
    if (here) { $('place').textContent = here.name; $('about').textContent = reword(here.line); }
  }
  $('lap').classList.toggle('on', on);
  $('about').classList.toggle('on', on && t - placeSince < 6 && !lapDone(t));
  if ($('beats').value !== lap.beat) { $('beats').value = lap.beat; $('count').textContent = `${lap.beat} of ${BEATS} heartbeats`; }
}
// The pulse that is pushing right now: from the camera, or from the simulated heart
function pulseNow(t, e) {
  if (mode === 'simulated') {
    const v = bpm || (t - last < 1.5 && gap ? 60 / gap : 0);
    return v ? { v, confidence: 100 } : null;
  }
  return ride.riding(e) && ride.reading.fresh(e) ? ride.reading.clearest(e) : null;
}
function updatePulse(t, e, dt) {
  motion.lift = pulse.ease(dt);
  if (mode === 'ask' || t - pulseAt < 1) return;
  pulseAt = t;
  pulse.add(t, pulseNow(t, e));
  $('pulse').classList.toggle('on', lap.pushes > 0);
  $('pulse').classList.toggle('up', pulse.up);
  $('bpm').textContent = pulse.now === null ? '–' : Math.round(pulse.now);
  $('calm').textContent = pulse.calm === null ? '' : `calm: ${Math.round(pulse.calm)}`;
  drawTrail($('trail'), pulse, t);
}
const lapDone = t => t - lap.doneAt < 7 ? lapWords(lap.times.at(-1)) : '';
let shown = '';
function setCaption(text) {
  if (text === shown) return;
  shown = text;
  $('caption').classList.toggle('on', !!text);
  if (text) $('caption').textContent = text; // empty text fades out with its old words
}

// ---------- keys
const takeNote = (kind, e) => window.camera.note(epoch() - (performance.now() - e.timeStamp) / 1000, kind); // when the key went down
// The keyboard is far away when you sit well. In the neck test a click also notes a beat.
addEventListener('pointerdown', e => { if (document.body.classList.contains('blind') && !e.target.closest('button')) takeNote('tap', e); });
let idleTimer;
function wake() {
  document.body.classList.remove('idle');
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => document.body.classList.toggle('idle', mode !== 'ask'), 5000);
}
addEventListener('mousemove', wake);
addEventListener('keydown', e => {
  if (e.repeat || e.ctrlKey || e.altKey || e.metaKey) return;
  if (e.key === 'Escape') { if (mode === 'ask') window.close(); else leave(); return; }
  if (mode === 'ask') { if (e.key.toLowerCase() === 'r') startReplay(); return; }
  if (hearts.choosing && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); pick(e.key === 'ArrowLeft' ? -1 : 1); return; }
  if (e.key.toLowerCase() === 'g') {
    // A second press while the first round is still on its way does not turn it off: the person is only waiting
    const waiting = game === 'open' && hearts.phase === 'off' && !hearts.rounds.length;
    if (hearts.choosing) motion.glide(false, clock());
    if (hearts.phase !== 'off') hearts.phase = 'off';
    game = game === 'open' && !waiting ? 'off' : 'open';
    gameNote = { t: clock(), key: true, words: game === 'off' ? 'Two hearts is off.' : waiting || mode === 'live' && !ride.riding(epoch()) ? 'Two hearts is on. It starts when your pulse is clear.' : 'Two hearts: a new round after every answer.' };
    return;
  }
  if (e.key.toLowerCase() === 'h' && mode === 'live') {
    byEar = !byEar;
    if (hearts.choosing) { roundByEar ||= byEar; [$('two-title').textContent, $('two-line').textContent] = askWords(false, byEar); }
    else gameNote = { t: clock(), key: true, words: byEar ? 'Two hearts: you will hear your own heart.' : 'Two hearts: no sound. Feel your pulse with two fingers.' };
    return;
  }
  if (e.key.toLowerCase() === 'd') { $('panel').hidden = !$('panel').hidden; panelAt = 0; }
  if (e.target.closest?.('button')) return;
  if (mode === 'live') {
    if (e.key.toLowerCase() === 'c') { view = !looking; return; }
    if (e.key.toLowerCase() === 'b') {
      if (test?.dark) takeNote('see', e);
      test = test && test.phase !== 'done' ? null : new NeckTest();
      setBlind(false);
      return;
    }
    const note = { ' ': 'tap', m: 'mark' }[e.key.toLowerCase()];
    if (!note) return;
    e.preventDefault();
    takeNote(note, e);
  }
  if (mode !== 'simulated') return;
  if (e.code === 'Space') { e.preventDefault(); oneBeat(); }
  else if (e.key === '1') setRate(70);
  else if (e.key === '2') setRate(105);
  else if (e.key === '0') setRate(0);
});

// The same controls as buttons, for a mouse or a finger
function oneBeat() { beat(clock()); if (bpm) next = last + 60 / bpm; }
$('hearts').addEventListener('click', e => {
  const button = e.target.closest('button');
  if (!button || mode !== 'simulated') return;
  button.blur();
  if (button.value === 'beat') oneBeat(); else setRate(+button.value);
});

// ---------- the picture fills the window, and gets lighter on a slower graphics card
const pace = new Pace(QUALITY.length);
function fitScene() { scene.fit(innerWidth * devicePixelRatio, innerHeight * devicePixelRatio, QUALITY[pace.level]); }
addEventListener('resize', fitScene);
fitScene();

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
  const s = stats(), lines = [`scene       ${show(s?.fps, 0)} frames per second, 95% under ${show(s?.slow, 1, ' ms')}, ${scene.r.domElement.width}×${scene.r.domElement.height}`];
  if (mode === 'simulated') lines.push(`heart       ${bpm || 'no'} beats per minute (simulated)`);
  else {
    const e = epoch(), live = ride.reading, score = ride.score();
    lines.push(
      `camera      ${show(live.fps, 1)} frames per second`,
      `check       ${live.code ?? '–'} ${VALIDATION[live.code]?.[0] ?? ''}`,
      `pulse       ${show(live.rate?.v, 0)} per minute${live.rate && !live.fresh(e) ? ' (old)' : ''}`,
      `confidence  ${show(live.rate?.confidence, 0)} of 100${live.rate?.stable ? ', stable' : ''}`,
      mode === 'replay' ? 'first pulse see the saved session' : `first pulse ${live.firstPulse === null ? `waiting, ${(e - live.started).toFixed(0)} s` : `after ${live.firstPulse.toFixed(1)} s`}`,
      `wave        ${show(live.delay, 2)} s late`,
      `beat clock  ${ride.jumpedAt !== null ? 'stopped, the reading jumped' : ride.clock.next === null ? 'waiting' : ride.clock.locked ? 'on a clear pulse' : 'following the rate'}`,
      `pushes      ${score.onTime} of ${score.pushes} on time, typical ${show(score.medianMs, 0, ' ms')}`);
    if (mode === 'live') lines.push('test keys   B: neck test, Space: a beat you feel, M: mark');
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
  const took = now - drawnAt;
  if (took < 12.5) return;
  drawnAt = now;
  if (pace.frame(now, document.hidden)) fitScene();
  frames.push(now);
  while (frames[0] < now - 5000) frames.shift();
  const t = clock(), e = epoch();
  if (mode === 'replay') for (const message of replay.due(e)) ride.take(message, e);
  updateEntrance(t, e);
  if ((mode === 'live' || mode === 'replay') && !leaving && ride.tick(e) && !entrance) {
    beat(t);
    if (mode === 'live') window.camera.pushed(e, ride.clock.fired.at(-1).locked);
  }
  if (mode === 'replay' && replay.done(e)) leave();
  if (mode === 'simulated' && t >= next) { beat(t); next = Math.max(next + 60 / bpm, t); }
  updatePulse(t, e, Math.min(.1, took / 1000));
  updateHearts(t, e);
  scene.draw({ ...motion.state(t), two: hearts.lights(t) });
  sound.flow(motion.v(t), motion.lift);
  updateLap(t);
  if (mode === 'simulated') setCaption(heartsCaption(t) || lapDone(t) || pulse.words(t, whose()) || simulatedCaption(t));
  updateTest(e);
  if (mode === 'live' || mode === 'replay') setCaption(entrance ? entranceCaption(t) : gameNote?.key && t - gameNote.t < 4 ? gameNote.words : test ? testCaption(ride.caption(e)) : ride.riding(e) && (heartsCaption(t) || lapDone(t) || pulse.words(t, whose())) || reword(ride.caption(e)));
  updateMirror(e);
  updatePanel(now);
}
setMode('ask');
requestAnimationFrame(frame);

window.heart = { stats, card, ride, motion, lap, pulse, hearts, blood }; // read by the checks
