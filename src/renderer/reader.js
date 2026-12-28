// A small pulse reader for the web page, which cannot run SmartSpectra: that one needs the app and a key.
// It reads only color. With each heartbeat the skin takes in a little more green light. Every part of the face gets a vote,
// and the parts that change together count the most. Outside the face it reads nothing: a wall can have the color of skin.
// The colors become one wave with the method of Wang et al. (2017), "Algorithmic principles of remote PPG" (POS).
// How it did against a finger sensor on 18 people: RESULTS.md. SmartSpectra reads more people, and also the breath.
export const COLUMNS = 40, ROWS = 30;
const CELLS = COLUMNS * ROWS;
const KEEP = 10;      // seconds of colors kept, only in memory
const FIRST = 9.6;    // seconds before the first try
const EVERY = .4;     // seconds between readings
const MARGIN = .3;    // the newest part of the wave can still change, so it waits
export const SLOWEST = 6; // pictures per second. In weak light many webcams give 7 or 8, each one open for longer: still 5 or more for each heartbeat
const EVEN = 15;      // steps per second of the sums, at least
const LATE = .07;     // its waves come this much later than SmartSpectra's, measured on the same 18 videos
const FAST = .33, SLOW = 1.5; // seconds between two beats: from 40 to 180 per minute
const CLEAR = 55, STILL = 35; // confidence, from 0 to 100, to believe the first pulse, and to go on believing
const CHANCE = .15, SURE = .35; // how much two halves of the face agree. On 14 pretend faces without a pulse, 0.12 or less in 95% of the readings; on 18 real ones, 0.3 to 0.8

// How much the colors of the face change, in % of each color. With a heartbeat, on the same 18 people, green changed 0.2 to 0.6 and
// red less than half of that. When someone moves, or a light changes, the three change together and much more
const PULSE = [.7, 1], RED = [.5, .8], REST = [.9, 1.6]; // believed up to the first number, and not at all from the second
// The other way: a wave with almost no green, or where red goes up while green goes down, is the light of the screen, that flashes with each push
const FAINT = [-.05, -.03], SCREEN = [.8, 1.5];
const within = (v, [good, bad]) => Math.min(1, Math.max(0, (bad - v) / (bad - good)));

const spread = a => { let s = 0; for (const v of a) s += v * v; return Math.sqrt(s / a.length) || 1e-9; };
// Takes away a moving average, then softens
function steady(values, half, soft) {
  const n = values.length, sum = new Float64Array(n + 1), out = new Float32Array(n);
  for (let i = 0; i < n; i++) sum[i + 1] = sum[i] + values[i];
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - half), b = Math.min(n, i + half + 1); out[i] = values[i] - (sum[b] - sum[a]) / (b - a); }
  if (!soft) return out;
  const weight = [], end = new Float32Array(n);
  for (let d = -soft; d <= soft; d++) weight.push(Math.exp(-2 * d * d / soft / soft));
  for (let i = 0; i < n; i++) {
    let s = 0, all = 0;
    for (let d = Math.max(-soft, -i); d <= Math.min(soft, n - 1 - i); d++) { s += weight[d + soft] * out[i + d]; all += weight[d + soft]; }
    end[i] = s / all;
  }
  return end;
}
// Too dark or burned white, and there is no color to read. The tint does not matter: some cameras make skin look blue
const readable = (r, g, b) => Math.max(r, g, b) < 245 && .299 * r + .587 * g + .114 * b > 25;

// The oval of a face, from the place and size that the face finder gives: 0 in its middle, 1 on its edge
const WIDE = .45, HIGH = .62, DOWN = .05;
export const fromFace = ({ x, y, size }, across, down) => Math.hypot((across - x) * 4 / 3 / (WIDE * size), (down - y - DOWN * size) / (HIGH * size));

export class Reader {
  constructor() { this.clear(); }
  clear() { this.frames = []; this.face = null; this.agree = 0; this.sent = -Infinity; this.next = -Infinity; this.pace = null; this.found = false; this.skin = 0; this.lately = []; this.good = 0; }

  // cells: red, green and blue of each part of the picture, one after the other. t in seconds.
  // face: { x, y, size }, its middle and size as parts of the width and the height
  // Returns what SmartSpectra would send: { now, rate, wave }, or null when there is nothing to say yet
  add(t, cells, face) {
    if (this.frames.length && t - this.frames.at(-1).t > .5) this.clear(); // the picture stopped: start over
    if (t <= this.frames.at(-1)?.t) return null;
    this.frames.push({ t, cells });
    this.face = face ?? this.face;
    while (this.frames[0].t < t - KEEP) this.frames.shift();
    if (!this.face || t < this.next || t - this.frames[0].t < FIRST) return null;
    this.next = t + EVERY;
    return this.read(t);
  }

  read(now) {
    const f = this.frames, start = f[0].t, real = (f.length - 1) / (now - start), fps = Math.min(30, Math.max(EVEN, real)), n = Math.floor((now - start) * fps) + 1;
    if (real < SLOWEST) return null;
    // Pictures do not come at even steps, and the sums below need even steps
    const from = new Uint16Array(n), part = new Float32Array(n);
    for (let j = 0, k = 0; j < n; j++) {
      const t = start + j / fps;
      while (k < f.length - 2 && f[k + 1].t < t) k++;
      from[j] = k; part[j] = Math.min(1, Math.max(0, (t - f[k].t) / (f[k + 1].t - f[k].t)));
    }
    const at = (j, i) => { const a = f[from[j]].cells[i]; return a + part[j] * (f[from[j] + 1].cells[i] - a); };

    const mean = new Float32Array(CELLS * 3), skin = [];
    for (const { cells } of f) for (let i = 0; i < mean.length; i++) mean[i] += cells[i] / f.length;
    for (let c = 0; c < CELLS; c++) if (fromFace(this.face, (c % COLUMNS + .5) / COLUMNS, (Math.floor(c / COLUMNS) + .5) / ROWS) < 1 && readable(mean[3 * c], mean[3 * c + 1], mean[3 * c + 2])) skin.push(c);
    this.skin = skin.length;
    if (skin.length < 12) return null;

    // Which parts beat together
    const half = Math.round(.5 * fps);
    const lines = skin.map(c => { const v = new Float32Array(n); for (let j = 0; j < n; j++) v[j] = Math.log((at(j, 3 * c) + 1) / (at(j, 3 * c + 1) + 1)); return steady(v, half, 2); });
    const noise = lines.map(spread), typical = noise.toSorted((a, b) => a - b)[noise.length >> 1], calm = noise.map(s => s < 2.5 * typical);
    // Two halves of the face, like the squares of a chessboard, read apart. A heart beats in both. Noise and luck do not agree
    const halves = [new Float32Array(n), new Float32Array(n)];
    lines.forEach((line, i) => { if (calm[i]) { const side = halves[(skin[i] + Math.floor(skin[i] / COLUMNS)) % 2]; for (let j = 0; j < n; j++) side[j] += line[j] / noise[i]; } });
    let agree = 0; for (let j = 0; j < n; j++) agree += halves[0][j] * halves[1][j];
    this.agree = agree / n / spread(halves[0]) / spread(halves[1]);
    let weight = noise.map((s, i) => calm[i] ? 1 / s : 0);
    for (let turn = 0; turn < 6; turn++) {
      const all = new Float32Array(n);
      lines.forEach((line, i) => { if (weight[i]) for (let j = 0; j < n; j++) all[j] += weight[i] * line[j]; });
      const size = spread(all);
      weight = lines.map((line, i) => { if (!calm[i]) return 0; let s = 0; for (let j = 0; j < n; j++) s += line[j] * all[j]; return Math.max(0, s / n / size / noise[i]) ** 2 / noise[i]; });
    }
    const total = weight.reduce((a, b) => a + b, 0) || 1;
    const rgb = [0, 1, 2].map(k => { const v = new Float32Array(n); for (let j = 0; j < n; j++) { let s = 0; skin.forEach((c, i) => { if (weight[i]) s += weight[i] * at(j, 3 * c + k) / mean[3 * c + k]; }); v[j] = s / total; } return v; });

    // POS: two mixes of the three colors that light does not change, joined so that movement cancels
    const L = Math.round(1.6 * fps), pulse = new Float32Array(n), p = new Float32Array(L), q = new Float32Array(L);
    for (let a = 0; a + L <= n; a++) {
      const [mr, mg, mb] = rgb.map(v => { let s = 0; for (let k = a; k < a + L; k++) s += v[k]; return s / L; });
      let mp = 0, mq = 0, sp = 0, sq = 0;
      for (let k = 0; k < L; k++) { const r = rgb[0][a + k] / mr, g = rgb[1][a + k] / mg, b = rgb[2][a + k] / mb; p[k] = g - b; q[k] = g + b - 2 * r; mp += p[k] / L; mq += q[k] / L; }
      for (let k = 0; k < L; k++) { sp += (p[k] - mp) ** 2; sq += (q[k] - mq) ** 2; }
      const mix = Math.sqrt(sp / (sq || 1e-12));
      for (let k = 0; k < L; k++) pulse[a + k] -= p[k] - mp + mix * (q[k] - mq); // less green when more blood arrives
    }
    // Once the pace is known, slower movement goes away twice
    const wide = this.pace ? Math.max(6, Math.round(.6 * this.pace * fps)) : half;
    const wave = this.pace ? steady(steady(pulse, wide, 0), wide, Math.max(1, Math.round(.14 * this.pace * fps))) : steady(pulse, half, 2);

    // The pace: how long until the wave looks like itself again
    const last = wave.slice(Math.max(0, n - Math.round(8 * fps))), size = spread(last), like = [], peaks = [];
    for (let d = Math.round(FAST * fps); d <= Math.round(SLOW * fps); d++) { let s = 0; for (let k = d; k < last.length; k++) s += last[k] * last[k - d]; like[d] = s / (last.length - d) / size / size; }
    for (let d = Math.round(FAST * fps) + 1; d < like.length - 1; d++) if (like[d] > 0 && like[d] >= like[d - 1] && like[d] > like[d + 1]) peaks.push(d);
    if (!peaks.length) return null;
    // It also looks like itself after two beats, so the shortest good answer wins, helped by the pace it already had
    const score = d => like[d] + (this.pace ? .25 * Math.exp(-((Math.log(d / fps / this.pace) / .18) ** 2)) : 0), top = Math.max(...peaks.map(score));
    const best = peaks.find(x => score(x) > .75 * top), twice = best / fps > 1.15 && peaks.find(x => Math.abs(2 * x / best - 1) < .1 && like[x] > .35 * like[best]); // 41 per minute was 82, when only part of the time was clear
    const d = twice || best, [a, b, c] = [like[d - 1], like[d], like[d + 1]], beat = (d + (a - c) / (2 * (a - 2 * b + c) || 1)) / fps;
    if (b > .45) this.pace = this.pace ? .7 * this.pace + .3 * beat : beat;
    const both = Math.min(1, Math.max(0, (this.agree - CHANCE) / (SURE - CHANCE)));
    const confidence = Math.round(100 * Math.min(1, b) * both * this.blood(rgb, wave, n - last.length, half)), stable = confidence > 50;
    // Without a clear pulse it says nothing: two good readings in a row to begin, and two seconds of bad ones to stop.
    // Under 48 per minute it waits for eight: few hearts are that slow, and many movements are
    this.good = confidence >= CLEAR ? this.good + 1 : 0;
    this.lately = [...this.lately, confidence].slice(-5);
    if (this.found) this.found = this.lately.reduce((x, y) => x + y) / this.lately.length >= STILL;
    else this.found = this.good >= (beat > 1.25 ? 8 : 2) && this.lasts(last, fps, beat);
    if (!this.found) return null;

    const points = [], late = LATE + Math.max(0, 1 / real - 1 / 30) / 2; // a picture that stays open longer shows an older moment
    for (let j = 0; j < n; j++) { const t = start + j / fps - late; if (t > this.sent + .001 && t <= now - MARGIN - late) points.push({ t, v: wave[j] / size / 3, confidence, stable }); }
    if (points.length) this.sent = points.at(-1).t;
    return { now, rate: [{ t: now, v: 60 / beat, confidence, stable }], wave: points };
  }

  // Do the colors change like blood, or like a movement? From 0 to 1
  blood(rgb, wave, from, half) {
    const w = steady(wave, half, 0).slice(from), size = spread(w), colors = rgb.map(v => steady(v, half, 2).slice(from)), n = w.length;
    const [red, green] = colors.map(v => { let s = 0; for (let j = 0; j < n; j++) s += v[j] * w[j]; return -100 * s / n / size; });
    let rest = 0; for (let j = 0; j < n; j++) rest += (100 * colors[1][j] + green * w[j] / size) ** 2;
    this.colors = { red, green, rest: Math.sqrt(rest / n) };
    return green > 0 ? within(green, PULSE) * within(-green, FAINT) * within(red / green, RED) * within(-red / green, SCREEN) * within(this.colors.rest, REST) : 0;
  }
  // A heart keeps its pace in both halves of the time. A movement seldom does
  lasts(wave, fps, beat) {
    const like = part => { const d = Math.round(beat * fps), size = spread(part); let best = -1; for (let k = Math.round(.85 * d); k <= Math.round(1.18 * d); k++) { let s = 0; for (let j = k; j < part.length; j++) s += part[j] * part[j - k]; best = Math.max(best, s / (part.length - k) / size / size); } return best; };
    return Math.min(like(wave.slice(0, wave.length >> 1)), like(wave.slice(wave.length >> 1))) > .3;
  }
}
