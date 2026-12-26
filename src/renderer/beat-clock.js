// Beat clock: turns SmartSpectra's late pulse wave into beats that land on time.
// Why: the wave reaches the app about 1.2 to 1.6 s after the heart moved. Showing a
// beat when its peak arrives is late by one or two beats. This clock looks at the last
// beats it has seen, predicts the next one, and later checks its own prediction.
// All times are seconds on the same clock as the SDK samples (epoch microseconds / 1e6).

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

export class BeatClock {
  constructor({ lead = 0 } = {}) { this.lead = lead; this.s = []; this.r = []; this.next = null; this.period = null; this.agree = 0; this.fired = []; this.seen = []; this.lastT = -Infinity; }
  // rate: {t, bpm, confidence} from cardio.pulseRate
  addRate(r) { this.r.push(r); if (this.r.length > 5) this.r.shift(); }
  // samples: [{t, v}] from cardio.arterialPressureTrace, now: seconds
  addWave(samples, now) {
    for (const p of samples) if (p.t > this.lastT) { this.s.push(p); this.lastT = p.t; }
    while (this.s.length && this.s[0].t < this.lastT - 12) this.s.shift();
    if (!this.r.length) return; const rate = 60 / median(this.r.map(r => r.bpm)), end = this.lastT;
    const all = findBeats(this.s, rate).filter(t => t < end - .12); if (all.length < 4) return;
    for (const t of all) if (t < end - 1 && (!this.seen.length || t > this.seen[this.seen.length - 1] + .5 * rate)) this.seen.push(t);
    const k = all.slice(-6), gaps = k.slice(1).map((t, i) => t - k[i]), T = .5 * rate + .5 * median(gaps); this.period = T;
    let x = 0, y = 0, W = 0; k.forEach((t, i) => { const w = .5 + .5 * i / (k.length - 1), a = 2 * Math.PI * (((t - k[0]) % T) / T); x += w * Math.cos(a); y += w * Math.sin(a); W += w; });
    this.agree = Math.hypot(x, y) / W; let goal = k[0] + (((Math.atan2(y, x) / (2 * Math.PI)) + 1) % 1) * T; goal += Math.ceil((now - goal) / T) * T;
    if (this.next === null) { this.next = goal; return; }
    if (this.agree > .5) { const e = ((goal - this.next + T / 2) % T + T) % T - T / 2; this.next = Math.max(now, this.next + .5 * e); }
  }
  get confidence() { return this.r.length ? median(this.r.map(r => r.confidence)) : 0; }
  // Only call a push "your heartbeat" when this is true. Otherwise say it follows your pulse rate.
  get locked() { return this.next !== null && this.agree > .85 && this.confidence >= 75; }
  // Call every frame. Returns true on the frame where the heart should beat.
  tick(now) { if (this.next === null || now + this.lead < this.next) return false; this.fired.push({ t: now, locked: this.locked }); this.next += this.period; return true; }
  drop() { this.s = []; this.r = []; this.next = null; this.agree = 0; this.lastT = -Infinity; }
  // Self check: distance from each push to the beat that the camera confirmed later.
  score(tolerance = .15) {
    const L = this.fired.filter(f => f.locked && this.seen.length && f.t < this.seen[this.seen.length - 1] + .3), e = L.map(f => Math.min(...this.seen.map(b => Math.abs(b - f.t))));
    return { pushes: L.length, onTime: e.filter(x => x <= tolerance).length, medianMs: Math.round(1000 * median(e)) };
  }
}
