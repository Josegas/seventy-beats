// Your blood, seen by the camera. With each heartbeat more blood reaches the skin and it takes in a little more green
// light: about 0.3%, far too little for an eye. SmartSpectra's pulse wave says when to look, so the app can measure how
// much each part of the picture changes with it. Only skin does, so a face appears by itself. Nothing here looks for faces.
// The web page does know where the face is, and there the light stays on it.
// The idea of making this visible comes from Eulerian Video Magnification (Wu et al., MIT, 2012).
import { fromFace } from './reader.js';

export const COLUMNS = 80, ROWS = 60;
const CELLS = COLUMNS * ROWS;
const KEEP = 14;     // seconds of pictures kept, only in memory
const LATE = [-1 / 15, 0, 1 / 15, 2 / 15, 1 / 5]; // seconds between the wave and the color, to try
// Where a face can be: the app shows an outline in the middle. The edges and the bottom hold other things that change
const PLACES = Array.from({ length: CELLS }, (_, i) => i).filter(i => { const x = i % COLUMNS / COLUMNS, y = Math.floor(i / COLUMNS) / ROWS; return x > .25 && x < .75 && y > .12 && y < .72; });
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;

// What is left after taking away a 1 second moving average
function steady(values, half) {
  const n = values.length, out = new Float32Array(n);
  let sum = 0, count = 0;
  for (let i = 0; i < Math.min(n, half); i++) { sum += values[i]; count++; }
  for (let i = 0; i < n; i++) {
    if (i + half < n) { sum += values[i + half]; count++; }
    if (i - half - 1 >= 0) { sum -= values[i - half - 1]; count--; }
    out[i] = values[i] - sum / count;
  }
  return out;
}
const spread = a => Math.sqrt(a.reduce((s, v) => s + v * v, 0) / a.length) || 1e-9;

function soften(map) {
  const out = new Float32Array(CELLS), weight = [];
  for (let d = -2; d <= 2; d++) weight.push(Math.exp(-d * d / 2.8));
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLUMNS; x++) {
    let sum = 0, all = 0;
    for (let b = Math.max(-2, -y); b <= Math.min(2, ROWS - 1 - y); b++) for (let a = Math.max(-2, -x); a <= Math.min(2, COLUMNS - 1 - x); a++) {
      const w = weight[a + 2] * weight[b + 2];
      sum += w * map[(y + b) * COLUMNS + x + a]; all += w;
    }
    out[y * COLUMNS + x] = sum / all;
  }
  return out;
}

export class Blood {
  constructor() { this.clear(); }
  clear() { this.frames = []; this.points = []; this.map = null; }

  // cells: for each part of the picture, how green it is compared with red, as a logarithm
  frame(t, cells) {
    if (this.map || cells.length !== CELLS || t <= (this.frames.at(-1)?.t ?? -Infinity)) return;
    this.frames.push({ t, cells });
    while (this.frames[0].t < t - KEEP) this.frames.shift();
  }
  wave(samples) {
    for (const p of samples) if (p.t > (this.points.at(-1)?.t ?? -Infinity)) this.points.push({ t: p.t, v: p.v });
    while (this.points[0]?.t < this.points.at(-1).t - KEEP) this.points.shift();
  }
  // The wave at one moment. null outside of what is known
  at(t) {
    const p = this.points, i = p.findIndex(q => q.t >= t);
    if (i < 1) return null;
    return p[i - 1].v + (p[i].v - p[i - 1].v) * (t - p[i - 1].t) / (p[i].t - p[i - 1].t);
  }
  // The same from 0, between beats, to 1, at the top of a beat
  level(t) {
    const v = this.at(t);
    if (v === null) return 0;
    const near = this.points.filter(p => Math.abs(p.t - t) < 1.2).map(p => p.v), low = Math.min(...near), high = Math.max(...near);
    return high > low ? (v - low) / (high - low) : 0;
  }

  // Measures every part of the picture against the wave. Returns the map, or null when no skin stands out.
  // face: { x, y, size }, only when a face finder knows it
  learn(face = null) {
    const edge = face && Float32Array.from({ length: CELLS }, (_, i) => Math.min(1, Math.max(0, (1.25 - fromFace(face, (i % COLUMNS + .5) / COLUMNS, (Math.floor(i / COLUMNS) + .5) / ROWS)) / .25)));
    const places = face ? Array.from(edge.keys()).filter(i => edge[i] === 1) : PLACES;
    if (!places.length) return null;
    const used = this.frames.filter(f => this.at(f.t - LATE[0]) !== null && this.at(f.t - LATE.at(-1)) !== null), n = used.length;
    if (n < 55 || used.at(-1).t - used[0].t < 8) return null;
    const half = Math.round(.5 * (n - 1) / (used.at(-1).t - used[0].t));
    const lines = Array.from({ length: CELLS }, (_, i) => steady(used.map(f => f.cells[i]), half)), noise = lines.map(spread);
    // One delay for the whole picture: the one where the skin answers best
    const found = LATE.map(late => {
      const wave = steady(used.map(f => this.at(f.t - late)), half), height = spread(wave);
      const change = lines.map(line => { let sum = 0; for (let k = 0; k < n; k++) sum += line[k] * wave[k]; return -sum / n / height; }); // less green when more blood arrives
      const soft = soften(change.map((c, i) => c / (noise[i] / Math.sqrt(n / 2.2)))); // compared with what chance would give
      if (face) for (let i = 0; i < CELLS; i++) soft[i] *= edge[i];
      const top = places.reduce((best, i) => soft[i] > soft[best] ? i : best, places[0]);
      return { late, change, soft, top, places };
    }).reduce((best, f) => f.soft[f.top] > best.soft[best.top] ? f : best);
    this.tried = this.describe(found);
    // In doubt, show nothing. On 18 recorded people these limits showed 14 glows, all of them on the face (see RESULTS.md)
    // Blood changes the color of a face by about 1%. A change of 3% or more is the light or the camera
    const { strength, chance, parts, percent } = this.tried;
    this.map = strength > 1.3 && strength > 1.5 * chance && parts >= 25 && percent < 3 ? this.tried : null;
    if (this.map) this.frames = [];
    return this.map;
  }

  describe({ late, change, soft, top, places }) {
    const near = [], [tx, ty] = [top % COLUMNS, Math.floor(top / COLUMNS)];
    for (let i = 0; i < CELLS; i++) if (soft[i] > .5 * soft[top] && Math.hypot(i % COLUMNS - tx, Math.floor(i / COLUMNS) - ty) < 14) near.push(i);
    const weight = near.reduce((s, i) => s + soft[i], 0), middle = f => near.reduce((s, i) => s + soft[i] * f(i), 0) / weight;
    const mx = middle(i => i % COLUMNS), my = middle(i => Math.floor(i / COLUMNS)), size = 2.4 * Math.sqrt(near.length / Math.PI);
    const far = i => Math.hypot(i % COLUMNS - mx, Math.floor(i / COLUMNS) - my) / size; // stray points away from the face are chance
    return {
      late, parts: near.length, strength: soft[top],
      chance: -Math.min(...places.map(i => soft[i])), // chance is as strong in both directions, and blood only goes one way
      glow: soft.map((v, i) => Math.min(1, Math.max(0, (v - .35 * soft[top]) / (.55 * soft[top]))) * Math.min(1, Math.max(0, 3 - 2 * far(i)))), // 0 to 1, for the drawing
      x: (mx + .5) / COLUMNS, y: (my + .5) / ROWS,
      percent: 100 * 2.8 * mean(near.map(i => change[i])), // from the lowest to the highest point of a beat
    };
  }
}

// The glow on black, brighter at the top of each beat
export function drawGlow(canvas, glow, level) {
  if (canvas.width !== COLUMNS) Object.assign(canvas, { width: COLUMNS, height: ROWS });
  const c = canvas.getContext('2d'), image = c.createImageData(COLUMNS, ROWS), b = .25 + .75 * level;
  for (let i = 0; i < CELLS; i++) {
    const k = glow[i] * b, hot = k * k;
    image.data.set([255 * Math.min(1, 1.5 * k), 190 * hot, 80 * hot * k, 255], 4 * i);
  }
  c.putImageData(image, 0, 0);
}
