// Reads a saved session and prints the numbers for RESULTS.md. The camera stays off.
//   npm run results             the newest session
//   npm run results -- <file>   another one
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { findBeats } from '../src/renderer/beat-clock.js';
import { LiveReading } from '../src/renderer/live.js';
import { Replay } from '../src/renderer/replay.js';
import { Ride } from '../src/renderer/ride.js';
import { VALIDATION } from '../src/renderer/words.js';

const ON_TIME = .15;
const median = a => { const b = [...a].sort((x, y) => x - y), n = b.length; return n ? (b[(n - 1) >> 1] + b[n >> 1]) / 2 : NaN; };
const late = (t, pushes) => t - pushes.reduce((best, p) => Math.abs(p - t) < Math.abs(best - t) ? p : best);

// A finger always reacts a little late, so its usual delay is removed before measuring.
export function compare(taps, pushes) {
  let delay = 0;
  for (let i = 0; i < 4; i++) delay += median(taps.map(t => late(t - delay, pushes)));
  return { delay, onTime: taps.filter(t => Math.abs(late(t - delay, pushes)) <= ON_TIME).length };
}

// Every heartbeat in the saved wave, found afterwards
function heartbeats(packets) {
  const samples = [], rates = packets.flatMap(p => p.rate.map(r => r[1]));
  for (const [t, v] of packets.flatMap(p => p.wave)) if (t > (samples.at(-1)?.t ?? -Infinity)) samples.push({ t, v });
  return rates.length ? findBeats(samples, 60 / median(rates)) : [];
}

// Plays the saved numbers through today's code, to score a ride again after a change.
export function rescore(saved) {
  const start = 1_790_000_000, ride = new Ride(), replay = new Replay(saved, start);
  ride.clear(start);
  for (let now = start; !replay.done(now); now += 1 / 72) {
    for (const message of replay.due(now)) ride.take(message, now);
    ride.tick(now);
  }
  return ride.score();
}

export function measure({ packets, pushes, fps, checks, notes = [], rounds: hearts2 = [], glow = null, score }) {
  const beats = pushes.map(p => p[0]), rates = packets.flatMap(p => p.rate), of = kind => notes.filter(n => n[1] === kind).map(n => n[0]);
  const end = Math.max(0, ...[packets.at(-1)?.now, checks.at(-1)?.[0], fps.at(-1)?.[0], beats.at(-1)].filter(Number.isFinite));
  const taps = of('tap').filter(t => beats.length && t > beats[0] && t < beats.at(-1) + 1), marks = of('mark'), hearts = heartbeats(packets);
  const count = (list, from, to) => list.filter(t => t >= from && t < to).length;

  // Complete rounds of counting. One that lost the pulse has no end.
  const rounds = notes.flatMap(([from, kind], i) => {
    const next = kind === 'round' && notes.slice(i + 1).find(n => n[1] !== 'tap' && n[1] !== 'mark');
    return next?.[1] === 'end' ? [{ seconds: next[0] - from, pushes: count(beats, from, next[0]), hearts: count(hearts, from, next[0]), taps: count(taps, from, next[0]) }] : [];
  });

  // The fair rival: a metronome at the same average pace. A clock that follows the heart must beat it.
  let neck = null;
  if (taps.length > 9) {
    const during = beats.filter(b => b > taps[0] - 1 && b < taps.at(-1) + 1), gap = (during.at(-1) - during[0]) / (during.length - 1);
    neck = { taps: taps.length, ...compare(taps, beats), metronome: compare(taps, during.map((_, i) => during[0] + i * gap)).onTime, hearts: hearts.length ? compare(taps, hearts).onTime : null, blind: of('blind').some(t => t < taps[0]) };
  }
  const edges = [0, ...marks, end], parts = edges.slice(1).map((to, i) => {
    const from = edges[i], bpm = rates.filter(r => r[0] >= from && r[0] < to).map(r => r[1]);
    return { from, to, pushes: count(beats, from, to), pulse: median(bpm), highest: Math.max(...bpm) };
  });
  const stops = beats.flatMap((last, i) => {
    const back = beats[i + 1] ?? null;
    if ((back ?? end) - last < 3) return [];
    const mark = marks.findLast(m => m < last + 3 && m > last - 15);
    return [{ last, back, afterMark: mark === undefined ? null : Math.max(0, last - mark) }];
  });
  // How much of the time the camera said each thing. The reason for a missing pulse is usually here.
  const said = new Map();
  checks.forEach(([t, code], i) => said.set(code, (said.get(code) ?? 0) + (checks[i + 1]?.[0] ?? end) - t));
  const says = [...said].map(([code, time]) => [VALIDATION[code]?.[0] ?? `code ${code}`, time / (end - checks[0][0])]).filter(s => s[1] >= .01).sort((a, b) => b[1] - a[1]);
  // The pulse needs a good place and good light for a while in a row, not in bits
  const live = new LiveReading();
  let steady = 0;
  for (const [t, code] of [...checks, [end]]) { steady = Math.max(steady, live.steady(t)); live.take({ type: 'validation', code }, t); }
  const delays = packets.filter(p => p.wave.length).map(p => p.now - p.wave.at(-1)[0]);
  return { seconds: end, fps: median(fps.map(f => f[1])), slowest: Math.min(...fps.map(f => f[1])), says, steady, firstPulse: packets.find(p => p.rate.length)?.now ?? null, waveLate: median(delays),
    pulse: median(rates.map(r => r[1])), confidence: median(rates.map(r => r[2])), pushes: beats.length, score: score ?? rescore({ packets, checks, fps }), rounds, neck, parts: marks.length ? parts : [], stops, hearts: hearts2, glow };
}

export function report(m) {
  const n = (x, digits = 0, unit = '') => Number.isFinite(x) ? x.toFixed(digits) + unit : '–', share = (a, b) => `${a} of ${b} (${Math.round(100 * a / b)}%)`;
  const lines = [
    `length        ${n(m.seconds)} s`,
    `camera        ${n(m.fps, 1)} frames per second, slowest ${n(m.slowest, 1)}      goal: 25 or more`,
    `camera says   ${m.says.map(([name, part]) => `${name} ${n(100 * part)}%`).join(', ') || '–'}      goal: Ok`,
    `all good      ${n(m.steady, 1)} s in a row at most      goal: 15, or the pulse cannot come`,
    `first pulse   ${m.firstPulse === null ? 'never came' : `after ${n(m.firstPulse, 1)} s`}      goal: under 30`,
    `wave          ${n(m.waveLate, 2)} s late      goal: 1 to 2`,
    `pulse         ${n(m.pulse)} per minute, confidence ${n(m.confidence)} of 100`,
    `pushes        ${m.pushes}. On a clear pulse and checked: ${m.score.pushes ? `${share(m.score.onTime, m.score.pushes)} within 150 ms, typical ${n(m.score.medianMs)} ms` : 'none'}`,
  ];
  if (m.glow) lines.push(`glow          ${m.glow[0] ? 'shown' : 'not shown'}. Strength ${n(m.glow[1], 1)} against ${n(m.glow[2], 1)} by chance, ${m.glow[3]} parts of the picture, change ${n(m.glow[4], 1)}%`);
  if (m.hearts.length) lines.push('', `Two hearts    ${m.hearts.filter(r => r[2]).length} of ${m.hearts.length} right. Luck gives ${m.hearts.length / 2}`,
    ...m.hearts.map(([t, s, right, d, byEar], i) => `  round ${String(i + 1).padStart(2)}    ${right ? 'right' : 'wrong'} after ${n(s, 1)} s, the stranger beat ${n(Math.abs(100 * d))}% ${d > 0 ? 'faster' : 'slower'}${byEar === undefined ? '' : byEar ? ', by ear' : ', by feel'}`));
  if (m.rounds.length) lines.push('', 'Counting      goal: your number and the pushes 3 or fewer apart, every time',
    ...m.rounds.map((r, i) => `  round ${i + 1}     ${r.pushes} pushes in ${n(r.seconds)} s. The camera saw ${r.hearts} heartbeats${r.taps ? `, and you noted ${r.taps}` : ''}`));
  if (m.neck) lines.push('', `Beats you noted${m.neck.blind ? '' : '  (picture and sound were on: press B first for a fair test)'}`,
    `  on time     ${share(m.neck.onTime, m.neck.taps)} within 150 ms of a push      goal: 80%`,
    `  metronome   ${share(m.neck.metronome, m.neck.taps)} with a plain metronome at the same average pace`,
    ...(m.neck.hearts === null ? [] : [`  camera      ${share(m.neck.hearts, m.neck.taps)} within 150 ms of a heartbeat the camera saw`]),
    `  finger      ${n(Math.abs(1000 * m.neck.delay))} ms ${m.neck.delay < 0 ? 'before' : 'after'} the push, already removed`);
  if (m.parts.length) lines.push('', 'Between marks', ...m.parts.map((p, i) => `  ${i ? `mark ${i}` : 'start'} to ${i < m.parts.length - 1 ? `mark ${i + 1}` : 'end'}: ${n(p.to - p.from, 1)} s, ${p.pushes} pushes, pulse ${n(p.pulse)}, highest ${n(p.highest)}`));
  if (m.stops.length) lines.push('', 'Stops of 3 s or more', ...m.stops.map(s => `  last push at ${n(s.last, 1)} s${s.afterMark === null ? '' : `, ${n(s.afterMark, 1)} s after the mark (goal: under 5)`}${s.back === null ? '' : `, back after ${n(s.back - s.last, 1)} s`}`));
  return lines.join('\n');
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const folder = fileURLToPath(new URL('../sessions/', import.meta.url));
  const newest = () => fs.existsSync(folder) ? fs.readdirSync(folder).filter(f => f.endsWith('.json')).sort().at(-1) : null;
  const file = process.argv[2] ?? (newest() && path.join(folder, newest()));
  if (!file) { console.log('No saved session yet. Run "npm start" and turn the camera on first.'); process.exit(1); }
  console.log(`${path.basename(file)}\n\n${report(measure(JSON.parse(fs.readFileSync(file, 'utf8'))))}`);
}
