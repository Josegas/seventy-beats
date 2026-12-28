// The web page's own reader against the finger sensor of recorded people. It needs the videos, but no key and no credits:
//   node scripts/read-page.mjs folder [second to start from] [--slow] [--only=1314,2246]
// --slow: as a webcam in weak light, 7.5 pictures per second, each one open for longer. --only: some of the people
// The folder has <id>_before.avi or <id>_after.avi (FullHDwebcam) and the finger file of each one, as <id>_before.txt.
// Both are public: MCD-rPPG, https://huggingface.co/datasets/kyegorov/mcd_rppg (CC BY 4.0). Needs ffmpeg.
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { Reader, COLUMNS, ROWS } from '../src/renderer/reader.js';
import { Sight } from '../web/sight.js';
import { findBeats } from '../src/renderer/beat-clock.js';
import { read, ridePerson, total } from './people.mjs';

const options = process.argv.slice(2).filter(a => a.startsWith('--')), [folder, from = '0'] = process.argv.slice(2).filter(a => !a.startsWith('--')), FPS = 29.9, FROM = Number(from), N = COLUMNS * ROWS * 3, W = 320, H = 240;
const STEP = options.includes('--slow') ? 4 : 1, only = options.find(o => o.startsWith('--only='))?.slice(7).split(',');
if (!folder) { console.log('Use: node scripts/read-page.mjs folder [second to start from] [--slow] [--only=1314,2246]'); process.exit(1); }

// The colors of each picture, and where the face is, looked for as often as the page does
function colors(clip, seconds) {
  const { stdout } = spawnSync('ffmpeg', ['-v', 'error', '-ss', FROM, '-t', seconds, '-i', clip, '-vf', `scale=${W}:${H}:flags=area,format=rgb24`, '-f', 'rawvideo', '-'], { maxBuffer: 2 ** 31 });
  const sight = new Sight(), rgba = new Uint8Array(W * H * 4), faces = [];
  const frames = Array.from({ length: Math.floor(stdout.length / (W * H * 3)) }, (_, f) => {
    const cells = new Float32Array(N);
    if (f % 8 === 0) { for (let i = 0, at = f * W * H * 3; i < rgba.length; i += 4) { rgba[i] = stdout[at++]; rgba[i + 1] = stdout[at++]; rgba[i + 2] = stdout[at++]; } sight.look(f / FPS, rgba, W, H); }
    faces.push(sight.face);
    for (let y = 0, at = f * W * H * 3; y < H; y++) for (let x = 0; x < W; x++) { const c = 3 * ((y >> 3) * COLUMNS + (x >> 3)); cells[c] += stdout[at++] / 64; cells[c + 1] += stdout[at++] / 64; cells[c + 2] += stdout[at++] / 64; }
    return cells;
  });
  // These files keep one whole picture of every 12, and that blinks 2.5 times per second. A live camera does not do it, so
  // the average of each of the 12 places is taken away, every 6 seconds
  for (let start = 0; start + 180 <= frames.length; start += 180) {
    const block = frames.slice(start, start + 180);
    for (let k = 0; k < N; k++) {
      const places = new Float64Array(12); let all = 0;
      block.forEach((c, i) => { places[i % 12] += c[k] / 15; all += c[k] / 180; });
      block.forEach((c, i) => { c[k] -= places[i % 12] - all; });
    }
  }
  return frames.map((cells, i) => ({ cells, face: faces[i] }));
}
// The finger's signal is upside down in these files
function finger(file, seconds) {
  const v = fs.readFileSync(file, 'utf8').trim().split('\n').map((line, i) => ({ t: i / FPS - FROM, v: -line.split(/\s+/)[0] })).filter(p => p.t > 0 && p.t < seconds + 3);
  const level = v.map((p, i) => { const near = v.slice(Math.max(0, i - 15), i + 16); return p.v - near.reduce((s, q) => s + q.v, 0) / near.length; });
  let best = [0, 0];
  for (let k = 12; k <= 40; k++) { let c = 0; for (let i = k; i < level.length; i++) c += level[i] * level[i - k]; if (c > best[1]) best = [k, c]; }
  return findBeats(v, best[0] / FPS);
}

const results = [];
for (const person of read().filter(p => !only || only.includes(p.id))) {
  const name = path.join(folder, `${person.id}_${person.state === 'at rest' ? 'before' : 'after'}`), seconds = person.seconds, reader = new Reader(), packets = [];
  const pictures = colors(`${name}.avi`, seconds), flat = p => [p.t, p.v, p.confidence, +p.stable];
  for (let i = STEP - 1; i < pictures.length; i += STEP) {
    const cells = new Float32Array(N); for (let s = 0; s < STEP; s++) for (let k = 0; k < N; k++) cells[k] += pictures[i - s].cells[k] / STEP;
    const m = reader.add(i / FPS, cells, pictures[i].face);
    if (m) packets.push({ now: m.now + .03, rate: m.rate.map(flat), wave: m.wave.map(flat) });
  }
  const r = ridePerson({ seconds, packets, checks: [[0, 0]], finger: finger(`${name}.txt`, seconds) });
  results.push(r);
  console.log(`${person.id}  pushes ${r.pushes}  finger ${r.finger}  on time ${r.clear ? `${r.onTime} of ${r.clear}` : 'no clear pulse'}`);
}
const t = total(results);
console.log(`\nOne apart or less: ${t.within1} of ${t.people}. With a clear pulse: ${results.filter(r => r.clear).length}. On time: ${t.onTime} of ${t.clear}. A metronome at each person's own pace: ${t.metronome}.`);
