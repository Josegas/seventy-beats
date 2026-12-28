// Beat clock: turns SmartSpectra's late pulse wave into beats that land on time.
// Why: the wave reaches the app about 1.1 to 1.6 s after the heart moved. Showing a
// beat when its peak arrives is late by one or two beats. This clock looks at the last
// beats it has seen, predicts the next one, and later checks its own prediction.
// All times are seconds on the same clock as the SDK samples (epoch microseconds / 1e6).

const ON_TIME = .15; // a push this close to a beat, in seconds, counts as landing on it
const EDGE = .35;    // a top closer than this to the end of the wave is not a beat yet
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const median = a => { const b = [...a].sort((x, y) => x - y), n = b.length; return n ? (b[(n - 1) >> 1] + b[n >> 1]) / 2 : NaN; };

// 60 Hz grid, minus a 1 s moving average, then a short smoothing window.
function clean(s) {
  const t0 = s[0].t, n = Math.floor((s[s.length - 1].t - t0) * 60), x = new Float64Array(n);
  for (let i = 0, j = 0; i < n; i++) { const t = t0 + i / 60; while (j < s.length - 2 && s[j + 1].t <= t) j++; const a = s[j], b = s[j + 1], k = b.t > a.t ? (t - a.t) / (b.t - a.t) : 0; x[i] = a.v + (b.v - a.v) * Math.min(1, Math.max(0, k)); }
  const at = i => x[Math.min(n - 1, Math.max(0, i))], d = new Float64Array(n), y = new Float64Array(n);
  let sum = 0; for (let i = -30; i <= 30; i++) sum += at(i);
  for (let i = 0; i < n; i++) { d[i] = x[i] - sum / 61; sum += at(i + 31) - at(i - 30); }
  const w = []; let W = 0; for (let i = 0; i < 11; i++) { w.push(.5 - .5 * Math.cos(2 * Math.PI * i / 10)); W += w[i]; }
  for (let i = 0; i < n; i++) { let q = 0; for (let k = 0; k < 11; k++) q += w[k] * d[Math.min(n - 1, Math.max(0, i + k - 5))]; y[i] = q / W; }
  return { t0, y };
}

// Peaks at least 0.6 of a period apart and clearly above the local noise.
export function findBeats(samples, period) {
  if (samples.length < 90) return [];
  const { t0, y } = clean(samples), out = [], n = y.length;
  for (let i = 1; i < n - 1; i++) {
    if (!(y[i] >= y[i - 1] && y[i] > y[i + 1] && y[i] > 0)) continue;
    const a = Math.max(0, i - 150), b = Math.min(n, i + 150); let m = 0, q = 0; for (let k = a; k < b; k++) { m += y[k]; q += y[k] * y[k]; } m /= b - a;
    if (y[i] < .45 * Math.sqrt(Math.max(0, q / (b - a) - m * m))) continue;
    const last = out[out.length - 1];
    if (last !== undefined && (i - last) / 60 < .6 * period) { if (y[i] > y[last]) out[out.length - 1] = i; } else out.push(i);
  }
  return out.map(i => { const c = y[i - 1] - 2 * y[i] + y[i + 1]; return t0 + (i + (c ? .5 * (y[i - 1] - y[i + 1]) / c : 0)) / 60; });
}

// A steady rhythm through some beats: a moment it passes through, and how well the beats agree, 0 to 1.
// With fade below 1 the newest beats count more.
function rhythm(beats, period, fade) {
  let x = 0, y = 0, W = 0;
  beats.forEach((t, i) => {
    const w = fade ** (beats.length - 1 - i), a = 2 * Math.PI * (t - beats[0]) / period;
    x += w * Math.cos(a); y += w * Math.sin(a); W += w;
  });
  return { at: beats[0] + period * Math.atan2(y, x) / (2 * Math.PI), agree: Math.hypot(x, y) / W };
}

export class BeatClock {
  // lead: seconds to push before the peak of the camera's wave. See LEAD in ride.js
  constructor({ lead = 0 } = {}) {
    this.lead = lead;
    this.fired = [];   // every push: when it should be felt, if the pulse was clear, and later how far the real beat was
    this.seen = [];    // beats the wave has confirmed
    this.near = [];    // the newest ones, which can still move a little
    this.checked = 0;  // how many pushes the wave has already passed
    this.until = -Infinity;
    this.drop();
  }

  // Forget the signal, for example when the face goes away. The pushes and their score stay.
  // The last pushes never got a wave to compare with, and the one that comes later says nothing about them.
  drop() { this.s = []; this.r = []; this.near = []; this.next = null; this.period = null; this.agree = 0; this.lastT = -Infinity; this.from = this.checked = this.fired.length; }

  // rate: {t, bpm, confidence} from cardio.pulseRate
  addRate(r) { this.r.push(r); if (this.r.length > 5) this.r.shift(); }

  // samples: [{t, v}] from cardio.arterialPressureTrace, now: seconds
  addWave(samples, now) {
    for (const p of samples) if (p.t > this.lastT) { this.s.push(p); this.lastT = p.t; }
    while (this.s.length && this.s[0].t < this.lastT - 12) this.s.shift();
    if (!this.r.length) return;
    const rate = 60 / median(this.r.map(r => r.bpm)), end = this.lastT;
    this.until = end - EDGE;
    const all = findBeats(this.s, rate).filter(t => t < end - .12);
    if (all.length < 4) return;
    for (const t of all) if (t < end - 1 && (!this.seen.length || t > this.seen.at(-1) + .5 * rate)) this.seen.push(t);
    this.near = all.filter(t => t < end - EDGE && t > (this.seen.at(-1) ?? -Infinity) + .5 * rate);
    this.check();

    // How steady the last 6 beats are. This only decides what the screen may claim.
    const gaps = all.slice(-6).map((t, i, k) => t - k[i - 1]).slice(1);
    this.agree = rhythm(all.slice(-6), .5 * rate + .5 * median(gaps), .87).agree;

    // Where the next beat goes. A heart changes pace with every breath, so the newest beats know best.
    // A gap far from the measured rate is a beat the wave missed or doubled.
    const near = gaps.slice(-2).filter(g => g > .7 * rate && g < 1.4 * rate);
    const T = this.period = near.length ? .3 * rate + .7 * mean(near) : rate;
    const goal = rhythm(all.slice(-3), T, .5).at, at = now + this.lead;
    if (this.next === null) { this.next = goal + Math.ceil((at - goal) / T) * T; return; }
    if (this.agree <= .5) return;
    // Move the next push to the nearest moment of that rhythm, but keep it one beat away from the last one:
    // two pushes never come together, and a doubtful wave cannot put the heart on hold.
    this.next += ((goal - this.next + T / 2) % T + T) % T - T / 2;
    if (this.fired.length > this.from) { const last = this.fired.at(-1).t; this.next = Math.min(last + 1.4 * rate, Math.max(last + .8 * rate, this.next)); }
    this.next = Math.max(at, this.next);
  }

  // Once the wave has passed a push, both beats around it are known: note how far the nearest was.
  check() {
    for (; this.checked < this.fired.length && this.fired[this.checked].t <= this.seen.at(-1); this.checked++) {
      const f = this.fired[this.checked];
      f.off = Math.min(...this.seen.slice(-40).map(b => Math.abs(b - f.t)));
    }
  }

  // Every heartbeat that was measured, and until when. Nothing here is predicted. Both stay when the signal is lost.
  get known() { return [...this.seen.slice(-90), ...this.near]; }
  get knownUntil() { return this.until; }

  // An old rate says nothing about now. The SDK sends one about every second.
  get confidence() { return this.r.length && this.lastT - this.r.at(-1).t < 3 ? median(this.r.map(r => r.confidence)) : 0; }
  // A clear pulse: the last beats agree and SmartSpectra trusts its own reading.
  get locked() { return this.next !== null && this.agree > .85 && this.confidence >= 75; }
  // Only call a push "your heartbeat" when this is true: a clear pulse, and 4 of the last 6 checked pushes landed.
  get proven() { return this.locked && this.fired.slice(Math.max(this.from, this.checked - 6), this.checked).filter(f => f.off <= ON_TIME).length >= 4; }

  // Clear enough for a fair round of the two hearts: 6 of the last 8 checked pushes landed within 0.1 s.
  get steady() { return this.proven && this.fired.slice(Math.max(this.from, this.checked - 8), this.checked).filter(f => f.off <= .1).length >= 6; }

  // Call every frame. Returns true on the frame where the heart should beat.
  tick(now) {
    if (this.next === null || now + this.lead < this.next) return false;
    this.fired.push({ t: now + this.lead, locked: this.locked });
    this.next += this.period;
    return true;
  }

  // Self check, only for pushes made on a clear pulse. The last ones before a stop have no wave to compare with.
  score() {
    const clear = this.fired.filter(f => f.locked), off = clear.filter(f => f.off !== undefined).map(f => f.off);
    return { pushes: off.length, onTime: off.filter(x => x <= ON_TIME).length, medianMs: Math.round(1000 * median(off)), unchecked: clear.length - off.length };
  }
}
