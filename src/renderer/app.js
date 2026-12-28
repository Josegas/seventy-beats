// Four states: ask for permission, ride live, replay a saved ride, or ride with a simulated heart.
// A simulated beat and a camera reading are never shown together, and each state carries its own label.
import { createScene, HeartMotion, QUALITY } from './scene.js';
import { HeartSound } from './sound.js';
import { Pace } from './pace.js';
import { Lap, BEATS, placeAt, lapWords, lapsWords } from './lap.js';
import { drawWave, PLACE } from './live.js';
import { Ride, scoreWords, FINDING, DIM } from './ride.js';
import { Pulse, drawTrail } from './pulse.js';
import { NeckTest } from './neck-test.js';
import { Blood, drawGlow } from './blood.js';
import { findBeats } from './beat-clock.js';
import { TwoHearts, askWords, answerWords, heartsWords } from './two-hearts.js';
import { Lungs, breatheWords, waitWords, toldWords, breathsWords } from './lungs.js';
import { WIDE, Chest, BREATH, guideAt, breathingIn } from './breath.js';
import { drawPace } from './trails.js';
import { chooseStretch, beatsOf as beatsFor, portraitWords, drawPortrait } from './portrait.js';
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
  simulated: { label: 'SIMULATED', leave: 'Back', keys: 'Space: one beat  ·  1: 70 per minute  ·  2: 105 per minute  ·  0: stop the heart  ·  L: lungs  ·  G: two hearts  ·  D: numbers  ·  F: full screen  ·  Esc: back' },
  live: { label: 'LIVE', leave: 'Turn camera off', keys: 'L: breathe in the lungs  ·  G: more rounds by ear, G again to stop  ·  F: full screen  ·  Esc: turn camera off' },
  replay: { label: 'REPLAY', leave: 'Back', keys: 'G: two hearts  ·  D: numbers  ·  F: full screen  ·  Esc: back' },
};
// The closest stranger means something only after a few rounds
function foundWords() {
  const { right, of, closest } = hearts.score();
  return heartsWords({ right, of, closest: of > 2 ? closest : null }, heard(), allByFeel()) + breathsWords(lungs.rounds, whose());
}
let steps = [], airs = []; // for the picture at the end: every push, and every round in the lungs
let mode = 'ask', replay = null, leaving = false, pulseAt = -Infinity;
// On the web page the saved ride belongs to someone else, so the words change from "your" to "their"
const whose = () => mode === 'simulated' ? 'The' : mode === 'replay' && window.camera.web ? 'Their' : 'Your';
const reword = text => whose() === 'Their' ? text.replace(/^Hold still\. /, '').replaceAll('your', 'their').replaceAll('Your', 'Their') : text;
// The picture of a ride with a real heart: only the heartbeats that the camera measured. It is saved only if the person says so
const stretch = () => mode === 'simulated' ? null : beatsFor(ride.clock.seen, steps, chooseStretch(steps, airs), lungs.weights);
function showPortrait(from) {
  const beats = from === 'ask' ? null : stretch();
  $('portrait').hidden = !beats;
  if (!beats) return;
  const words = portraitWords(beats, chooseStretch(steps, airs).air?.round, whose(), from === 'live' && window.camera.web ? 'the web page' : 'SmartSpectra');
  drawPortrait($('picture'), beats, words);
  $('picture').setAttribute('aria-label', words.join(' '));
}
$('save-picture').addEventListener('click', () => $('picture').toBlob(blob => {
  const a = document.createElement('a'), url = URL.createObjectURL(blob);
  a.href = url; a.download = 'my-seventy-beats.png'; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}));
function setMode(name, { trouble = '', result = '' } = {}) {
  if (name === 'ask') showPortrait(mode); else { steps = []; airs = []; finished = false; $('portrait').hidden = true; }
  mode = name;
  document.body.classList.remove(...Object.keys(MODES));
  document.body.classList.add(name);
  $('mode').textContent = MODES[name].label + (name === 'live' && window.camera.web ? ' · read by this page' : name === 'replay' && window.camera.web ? ' · read by SmartSpectra' : '');
  $('leave').textContent = MODES[name].leave;
  $('keys').textContent = MODES[name].keys;
  $('problem').textContent = trouble;
  $('problem').hidden = !trouble;
  $('result').textContent = result;
  $('result').hidden = !result;
  if (name === 'ask') { offerReplay(); offerKey(); }
  test = null;
  setBlind(false);
  view = null;
  setRate(0);
  first = null; last = -Infinity;
  motion.restart();
  motion.gentle = $('gentle').checked;
  hearts.clear(); game = 'lap'; gameNote = null; earLap = null;
  lungs.clear(); lungs.weights = name === 'live' && window.camera.web ? WIDE : undefined; airLap = null; made = []; walls = 0; if (name === 'ask') chest.clear();
  blood.clear(); entrance = null; entered = name !== 'live'; pictures = [];
  document.body.classList.remove('glow', 'dive', 'inside', 'air', 'soon', 'lost');
  sound.air(0, 0, false);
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
// 'lap': one round in the artery, on every lap. 'open', key G: more rounds by ear. 'off'
const hearts = new TwoHearts();
let game = 'lap', gameNote = null, wantedAt = null, earLap = null;
const EAR = [10, 22], AIR = [58, 65]; // the heartbeats of the lap where each round can start
const lapNow = () => Math.floor((lap.pushes - 1) / BEATS), within = ([from, to]) => lap.beat >= from && lap.beat <= to;
const heard = () => mode !== 'live'; // nobody can feel a saved or a simulated heart
// With the camera you hear your own heart too, because many people cannot find their pulse. Key H turns that sound off, to play by feel.
let byEar = true, roundByEar = true;
const audible = () => heard() || byEar;
const allByFeel = () => hearts.rounds.length > 0 && hearts.rounds.every(r => !r.byEar);
const wanted = () => !test && !lungs.on && motion.jumpTo === null && (game === 'open' && !within(AIR) || game === 'lap' && within(EAR) && earLap !== lapNow());
const paceNow = () => (mode === 'simulated' ? gap : ride.clock.period) ?? .86;
function pick(side) {
  const t = clock(), round = hearts.answer(side, t);
  if (!round) return;
  round.byEar = roundByEar;
  earLap = lapNow();
  motion.glide(false, t);
  if (mode === 'live') window.camera.round(epoch(), round.seconds, round.right, round.difference, roundByEar);
  const { right, of } = hearts.score(), [title, line] = answerWords(round, heard());
  $('two-title').textContent = title; $('two-line').textContent = `${line} ${right} of ${of} so far.`;
}
// Clear enough to play. The app asks that its last pushes landed on time. With the page's own reader and a slow webcam that cancelled
// 8 of 9 rounds, so there it is enough to see each heartbeat: the light keeps your pace within 1.5% (RESULTS.md)
const fair = (e, opening) => mode === 'live' && window.camera.web ? ride.riding(e) && ride.seeing(e) : opening ? ride.clock.steady : ride.riding(e) && ride.clock.proven;
function updateHearts(t, e) {
  const event = hearts.tick(t, mode === 'simulated' ? t - last < 2 : fair(e));
  if (event === 'cancelled' || event === 'late') { motion.glide(false, t); gameNote = { t, words: event === 'late' ? 'No answer. The stranger left.' : 'The pulse was not clear enough. That round does not count.' }; }
  if (event === 'late') earLap = lapNow();
  document.body.classList.toggle('two', hearts.phase !== 'off' || lungs.on);
  document.body.classList.toggle('told', hearts.phase === 'reveal' || lungs.phase === 'reveal');
  if (hearts.phase !== 'off' || !wanted()) wantedAt = null; else wantedAt ??= t;
}
function heartsCaption(t) {
  if (gameNote && t - gameNote.t < 4) return gameNote.words;
  if (wantedAt === null || hearts.rounds.length || t - lap.doneAt < 3.5) return '';
  return t - wantedAt > 15 ? 'Hold still. The game needs a clearer pulse.' : heard() ? 'Another heart is coming in. Listen to this one.' : byEar ? 'Another heart is coming in. Listen to yours.' : 'Another heart is coming in. Feel your pulse.';
}
$('two-picks').addEventListener('click', e => { const button = e.target.closest('button'); if (button) { button.blur(); pick(+button.value); } });

// ---------- the lungs: breathe slowly and move your own heart (see lungs.js)
// The words say when to breathe. The walls are your own chest, as the camera sees it, less than 0.1 s later. The light is your heart.
const lungs = new Lungs(), chest = new Chest();
let airLap = null, made = [], walls = 0, checkedAt = null;
const say = ([title, line]) => { if ($('two-title').textContent !== title) $('two-title').textContent = title; if ($('two-line').textContent !== line) $('two-line').textContent = line; };
// The heartbeats that were measured, and until when. A simulated heart knows its beats at once.
const beatsOf = (t, e) => mode === 'simulated' ? [t, made, t] : [e, ride.clock.known, ride.clock.knownUntil];
const seeing = (t, e) => mode === 'simulated' ? t - last < 2 : ride.seeing(e);
const breathKind = now => mode !== 'simulated' && chest.sees(now) ? mode === 'live' ? 'live' : 'saved' : 'guide';
function goToLungs(t) { motion.jump(AIR[0], t); lap.jump(AIR[0]); airLap = null; }
// The breath to compare the heart with in this round: your chest, when the camera saw it all the time, or the guide
function breathOf(now) {
  const own = mode !== 'simulated' && chest.sees(now) && chest.saw(lungs.from);
  return { own, at: own ? chest.during(lungs.from - 1, now) : t => guideAt(t, lungs.from) };
}
// result: 1 when the heart clearly followed the breath, 0 when not, -2 when the pulse was lost
function keepLungs(round, result) {
  if (mode !== 'live') return;
  const seen = chest.match(lungs.from, lungs.at);
  window.camera.breath(lungs.since, lungs.from, round.seconds, result, round.like, round.late, round.low || 0, round.high || 0, round.breaths, round.count, seen.like, seen.late, +round.own);
}
function updateLungs(t, e, dt) {
  const [now, mine, end] = beatsOf(t, e), clear = seeing(t, e), kind = breathKind(now);
  ride.breathing = lungs.on;
  if (mode !== 'simulated') chest.follow(now);
  if (mode === 'replay') { // a saved ride goes to the lungs when that person did, and breathes as they did
    const next = replay.breaths[0];
    if (next && e > next.since - 1.3 && !within(AIR) && motion.jumpTo === null) { if (hearts.phase !== 'off') { hearts.phase = 'off'; motion.glide(false, t); } goToLungs(t); }
    if (next && e >= next.since) { replay.breaths.shift(); if (clear) { lungs.open(now, mine, end, next); motion.glide(true, t, paceNow()); airLap = lapNow(); } }
  } else if (!lungs.on && !test && game !== 'off' && hearts.phase === 'off' && motion.jumpTo === null && within(AIR) && airLap !== lapNow()) {
    lungs.enter(now, mine, end, clear);
    motion.glide(true, t, paceNow());
    airLap = lapNow();
  }
  if (lungs.on) {
    // Which way the trace goes with a breath in is checked once per round, after one whole breath
    if (lungs.breathed(now) && checkedAt !== lungs.from && kind !== 'guide') { checkedAt = lungs.from; chest.up = chest.match(lungs.from, now).up; }
    const breath = breathOf(now), event = lungs.tick(now, mine, end, clear, breath);
    if (event === 'told') { airs.push({ from: lungs.from, to: now, round: lungs.round }); keepLungs(lungs.round, +lungs.round.clear); say(toldWords(lungs.round, whose())); }
    if (event === 'lost') { keepLungs(lungs.look(breath), -2); if (mode === 'replay') { lungs.phase = 'off'; motion.glide(false, t); } }
    if (event === 'cancelled') gameNote = { t, words: 'The pulse did not come back. The ride goes on.' };
    if (event === 'done' && mode !== 'replay') gameNote = { t, words: 'Press L to breathe here again.' };
    if (event === 'cancelled' || event === 'done') motion.glide(false, t);
    for (const height of lungs.sounds(now)) sound.note(height);
  }
  const { breathing, waiting } = lungs, guide = lungs.on ? lungs.air(now) : 0, inward = breathingIn(now, lungs.from), leading = breathing || waiting;
  document.body.classList.toggle('air', leading);
  document.body.classList.toggle('lost', waiting && mode === 'live');
  sound.air(guide, leading && now > lungs.from ? Math.abs(Math.sin(2 * Math.PI * (now - lungs.from) / BREATH)) : 0, inward);
  if (leading) {
    const word = now < lungs.from ? '' : inward ? 'Breathe in' : 'Breathe out';
    if ($('breathe').textContent !== word) $('breathe').textContent = word;
    $('breathe').style.opacity = word ? .35 + .65 * guide : 0;
    $('breathe').style.transform = `scale(${(.78 + .34 * guide).toFixed(4)})`;
    say(breathing ? breatheWords(now - lungs.from, whose(), kind) : waitWords(lungs.lost, mode === 'simulated' ? '' : VALIDATION[ride.reading.trouble(e)]?.[1] || (ride.reading.dim(e) ? DIM : ''), whose(), kind));
  }
  // The walls open at most from closed to open in 0.8 s, so a sudden move of the chest is never a jolt
  const goal = kind === 'guide' ? guide : chest.level(now), most = dt / (motion.gentle ? 2.4 : .8);
  walls += Math.max(-most, Math.min(most, (Math.min(1, Math.max(0, goal || 0)) - walls) * (1 - Math.exp(-dt / .14))));
  return now;
}

$('gentle').checked = matchMedia('(prefers-reduced-motion: reduce)').matches;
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
  if (answer.ok) setMode('live'); else { setMode('ask', { trouble: problem(answer.reason) }); if (answer.reason === 2) offerKey(true); }
});

// ---------- the key: pasted once, on the first screen. The web page has no camera, so it has no key
async function offerKey(again = false) {
  if (!$('key')) return;
  $('key').hidden = !again && await window.camera.hasKey();
  $('turn-on').disabled = !$('key').hidden && !again;
}
$('key')?.addEventListener('submit', async e => {
  e.preventDefault();
  const saved = await window.camera.saveKey($('key-text').value), trouble = saved ? '' : problem('bad-key');
  $('problem').textContent = trouble; $('problem').hidden = !trouble;
  if (!saved) return;
  $('key-text').value = '';
  $('key').hidden = true; $('turn-on').disabled = false; $('turn-on').focus();
});
$('get-key')?.addEventListener('click', () => window.camera.getKey());
$('key-text')?.addEventListener('focus', () => window.camera.typing(true)); // F must be a letter there, not full screen
$('key-text')?.addEventListener('blur', () => window.camera.typing(false));
async function leave() {
  if (leaving || mode === 'ask') return;
  leaving = true;
  let trouble = '';
  const from = mode, score = ride.score(), result = from === 'simulated' ? '' : foundWords() + reword(lapsWords(lap.times) + pulse.summary(whose()) + scoreWords(score));
  if (from === 'live') {
    $('leave').textContent = 'Turning off…';
    const { off } = await window.camera.stop(score).catch(() => ({ off: false }));
    if (!off) trouble = problem('still-on');
  }
  leaving = false;
  if (mode === from) setMode('ask', { trouble, result: from === 'replay' ? `Replay: ${result}` : result });
}
$('leave').addEventListener('click', () => { $('leave').blur(); leave(); });
const take = (message, e) => { ride.take(message, e); if (message.chest) chest.add(message.chest); };
window.camera.onNumbers(message => {
  if (message.type === 'face') { showRing(message); return; }
  if (message.type !== 'stopped') {
    if (mode === 'replay') return;
    take(message, epoch());
    if (message.type === 'pulse' && message.wave.length && (!entered || entrance)) { blood.wave(message.wave); if (entrance || !ride.reading.unsure) enter(); }
    return;
  }
  setMode('ask', { trouble: problem(message.off ? message.reason : 'still-on'), result: ride.clock.fired.length ? scoreWords(ride.score()) : '' });
});

// ---------- the person's own picture, to find a good place and good light
// Big while nothing pushes, small in the corner during the ride. The C key hides it or brings it back.
let view = null, looking = false, measuring = false, breathing = false;
function updateMirror(now) {
  const riding = ride.riding(now), blind = document.body.classList.contains('blind');
  const wanted = mode === 'live' && !leaving && !blind && (view ?? true);
  if (wanted !== looking || measuring !== !entered) { looking = wanted; measuring = !entered; window.camera.look(looking, measuring); }
  if (!looking) document.body.classList.remove('mirror');
  else document.body.classList.toggle('corner', (riding || lungs.on) && !entrance);
  document.body.classList.toggle('placed', ride.reading.code === 0);
  document.body.classList.toggle('help', PLACE.has(ride.reading.trouble(now)));
  document.body.classList.toggle('found', now - ringAt < 1.2);
  $('ring').style.strokeDasharray = `${Math.min(15, ride.reading.steady(now)).toFixed(2)} 15`;
  breathing = !entered && looking && chest.draw($('breath'), now) && document.body.classList.contains('mirror');
}
// The ring goes where the camera found the face. The picture is a mirror, and the ellipse lies on its side
let ringAt = -Infinity, facePlace = null;
function showRing({ x, y, size }) {
  ringAt = epoch(); facePlace = { x, y, size };
  for (const ring of document.querySelectorAll('.ring')) Object.assign(ring.style, { cx: `${320 * (1 - x)}px`, cy: `${240 * y}px`, rx: `${240 * .66 * size}px`, ry: `${240 * .5 * size}px` });
}
// The breath shows at once that the camera works, so the wait for the pulse feels shorter
function waitingWords(words, now) {
  if (words !== FINDING || now - ringAt > 1.2) return words;
  return ride.reading.steady(now) > 15 ? 'Almost there. Hold still…' : `Hold still until the ring closes.${breathing ? ' The line is your breath.' : ''}`;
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
  const map = blood.learn(window.camera.web ? facePlace : null), tried = blood.tried;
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
    $('mirror').style.transformOrigin = ''; // the small picture belongs in the corner again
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
let finished = false;
let bpm = 0, next = Infinity, first = null, last = -Infinity, gap = null;

function beat(t) {
  gap = t - last < 1.5 ? t - last : null;
  if (!lungs.on && (!hearts.choosing || audible())) sound.beat(gap ?? undefined, motion.lift, hearts.choosing);
  motion.beat(t);
  const whole = motion.held === null && lap.push(t); // the lap waits while two hearts beat
  if (mode !== 'simulated') steps.push({ t: epoch(), beat: lap.beat, counted: motion.held === null });
  if (whole) finished = !!stretch();
  if (mode === 'simulated') { made.push(t); while (made[0] < t - 60) made.shift(); }
  if (t - last > 6) first = t;                  // the heart comes back after a long silence
  last = t;
  if (hearts.push(t, paceNow(), wanted() && (mode === 'simulated' || fair(epoch(), true))) === 'open') {
    motion.glide(true, t, paceNow());
    roundByEar = audible();
    [$('two-title').textContent, $('two-line').textContent] = askWords(heard(), byEar);
  }
}

// In the lungs the simulated heart follows the breath, like a real one
const follow = t => lungs.on ? 8 * (2 * guideAt(t - .4, lungs.from) - 1) : 0;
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
function lapDone(t) {
  const s = t - lap.doneAt;
  return s < 6 ? lapWords(lap.times.at(-1)) : s < 12 && foundWords().trim() || (s < 20 && finished ? mode === 'replay' ? 'At the end you will see a picture of these heartbeats.' : 'Your heartbeats made a picture. Turn the camera off to see it.' : '');
}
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
  if (mode === 'ask') { if (e.key.toLowerCase() === 'r' && e.target.id !== 'key-text') startReplay(); return; }
  if (hearts.choosing && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { e.preventDefault(); pick(e.key === 'ArrowLeft' ? -1 : 1); return; }
  if (e.key.toLowerCase() === 'l' && mode !== 'replay' && !lungs.on && !entrance && lap.pushes) {
    if (hearts.phase !== 'off') { hearts.phase = 'off'; motion.glide(false, clock()); }
    if (game === 'off') game = 'lap';
    goToLungs(clock());
    return;
  }
  if (e.key.toLowerCase() === 'g') {
    // A second press while the first round is still on its way does not turn it off: the person is only waiting
    const waiting = game === 'open' && hearts.phase === 'off' && !hearts.rounds.length;
    if (hearts.choosing) motion.glide(false, clock());
    if (hearts.phase !== 'off') hearts.phase = 'off';
    game = game === 'open' && !waiting ? 'off' : 'open';
    gameNote = { t: clock(), key: true, words: game === 'off' ? 'Two hearts is off.' : waiting || mode === 'live' && !ride.riding(epoch()) ? 'Two hearts is on. It starts when your pulse is clear.' : 'Two hearts: a new round after every answer. Press G again to stop.' };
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
  const s = stats(), lines = [`scene       ${show(s?.fps, 0)} frames per second, 95% under ${show(s?.slow, 1, ' ms')}, ${scene.size.join('×')}`];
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
    if (live.detail) lines.push(`page        ${live.detail}`);
    else if (mode === 'live') lines.push('test keys   B: neck test, Space: a beat you feel, M: mark');
    drawWave($('wave'), live.wave);
  }
  lines.push(`card        ${card.match(/NVIDIA GeForce[^/(]*|Intel[^,(]*|AMD[^,(]*|Apple[^,(]*/)?.[0].trim() ?? card}`);
  $('numbers').textContent = lines.join('\n');
}

// At most 72 frames per second: every second refresh of a 144 Hz screen. Even steps look smoother
// than a faster, uneven rate, and the camera needs the spare power.
const WIDER = .34; // how much wider the lungs are drawn with a full breath
let drawnAt = -Infinity, drawnPace = false;
function frame(now) {
  requestAnimationFrame(frame);
  const took = now - drawnAt;
  if (took < 12.5) return;
  drawnAt = now;
  if (pace.frame(now, document.hidden)) fitScene();
  frames.push(now);
  while (frames[0] < now - 5000) frames.shift();
  const t = clock(), e = epoch();
  if (mode === 'replay') for (const message of replay.due(e)) take(message, e);
  updateEntrance(t, e);
  if ((mode === 'live' || mode === 'replay') && !leaving && ride.tick(e) && !entrance) {
    beat(t);
    if (mode === 'live') window.camera.pushed(e, ride.clock.fired.at(-1).locked);
  }
  if (mode === 'replay' && replay.done(e)) leave();
  if (mode === 'simulated' && t >= next) { beat(t); next = Math.max(next + 60 / (bpm + follow(t)), t); }
  updatePulse(t, e, Math.min(.1, took / 1000));
  updateHearts(t, e);
  const at = mode === 'ask' ? 0 : updateLungs(t, e, Math.min(.1, took / 1000)), lights = lungs.lights(at);
  scene.draw({ ...motion.state(t), two: lights ?? hearts.lights(t), air: WIDER * walls, still: lights?.apart ?? 0, even: mode === 'live' && window.camera.web ? 1 : 0 }); // the page reads your face, so the screen must not flash on it
  if (lungs.on || drawnPace) { drawPace($('air'), scene.spots[0], lungs, at); drawnPace = lungs.on; }
  sound.flow(motion.v(t), motion.lift);
  updateLap(t);
  if (mode === 'simulated') setCaption(heartsCaption(t) || lapDone(t) || pulse.words(t, whose()) || simulatedCaption(t));
  updateTest(e);
  if (mode === 'live' || mode === 'replay') setCaption(entrance ? entranceCaption(t) : gameNote?.key && t - gameNote.t < 4 ? gameNote.words : test ? testCaption(ride.caption(e)) : ride.riding(e) && (heartsCaption(t) || lapDone(t) || pulse.words(t, whose())) || reword(waitingWords(ride.caption(e), e)));
  updateMirror(e);
  updatePanel(now);
}
setMode('ask');
requestAnimationFrame(frame);

window.heart = { stats, card, ride, motion, lap, pulse, hearts, blood, lungs, chest, walls: () => walls }; // read by the checks
