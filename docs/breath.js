// Breathing moves the heart: it beats faster while you breathe in and slower while you breathe out.
// Here: the guide for one slow breath, the movement of the chest that the camera sees, and the pace of a heart as a line.
// All times are seconds on the SDK's clock.

// 5.5 breaths per minute, as long in as out: the pace that moved the heart the most in one study (Lin et al., 2014).
export const IN = 5.5, OUT = 5.5, BREATH = IN + OUT;
// From 0, empty lungs, to 1, full. since: when the first breath in began
export const guideAt = (t, since) => t < since ? 0 : .5 - .5 * Math.cos(2 * Math.PI * (t - since) / BREATH);
export const breathingIn = (t, since) => (t - since) % BREATH < IN;

// Beyond an edge a line bends softly and never goes further than this much more, so a sudden big wave keeps its shape
export const soften = (x, edge, more) => Math.abs(x) <= edge ? x : Math.sign(x) * (edge + more * Math.tanh((Math.abs(x) - edge) / more));
const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const median = a => { const b = a.toSorted((x, y) => x - y), n = b.length; return n ? (b[(n - 1) >> 1] + b[n >> 1]) / 2 : NaN; };
export function likeness(a, b) { // correlation, from -1 to 1
  const x = mean(a), y = mean(b); let xy = 0, xx = 0, yy = 0;
  for (let i = 0; i < a.length; i++) { xy += (a[i] - x) * (b[i] - y); xx += (a[i] - x) ** 2; yy += (b[i] - y) ** 2; }
  return xx && yy ? xy / Math.sqrt(xx * yy) : 0;
}

// The pace of a heart, from its beats: [{t, v}], v in beats per minute, each at the middle of a gap and softened with the
// gaps next to it. Each gap is compared with the ones around it, because one deep breath can take a heart from 70 to 100.
// A gap as long as two is a beat that the camera missed: it counts as two. Any other gap that does not fit is left out.
// weights: how much each gap and the ones next to it count. The small reader of the web page places each beat less exactly than
// SmartSpectra: against a finger sensor its waves looked twice as big, and over seven gaps they look right (RESULTS.md).
export const NEAR = [1, 2, 1], WIDE = [1, 2, 3, 4, 3, 2, 1];
export function paceLine(beats, weights = NEAR) {
  const gaps = beats.slice(1).map((b, i) => ({ t: (b + beats[i]) / 2, d: b - beats[i] }));
  const good = gaps.flatMap((g, i) => {
    const near = median([...gaps.slice(Math.max(0, i - 2), i), ...gaps.slice(i + 1, i + 3)].map(x => x.d)), r = g.d / (near || g.d);
    if (r > .62 && r < 1.45) return [g];
    return r > 1.6 && r < 2.4 ? [-1, 1].map(k => ({ t: g.t + k * g.d / 4, d: g.d / 2 })) : [];
  });
  if (weights === NEAR) return good.map((g, i) => ({ t: g.t, v: 240 / ((good[i - 1] ?? g).d + 2 * g.d + (good[i + 1] ?? g).d) }));
  return good.map((g, i) => {
    let long = 0, all = 0; // at both ends some of the gaps are missing, and the others count for them
    weights.forEach((w, k) => { const near = good[i + k - (weights.length >> 1)]; if (near) { long += w * near.d; all += w; } });
    return { t: g.t, v: 60 * all / long };
  });
}
// The pace at one moment. After the newest gap the line goes on with its trend for up to 3 seconds: the camera is late.
export function paceAt(line, t) {
  const n = line.length;
  if (!n) return NaN;
  const last = line[n - 1];
  if (t >= last.t) {
    const few = line.slice(-4), x = mean(few.map(p => p.t)), y = mean(few.map(p => p.v)); let up = 0, across = 0;
    for (const p of few) { up += (p.t - x) * (p.v - y); across += (p.t - x) ** 2; }
    return last.v + Math.max(-10, Math.min(10, .8 * (across ? up / across : 0) * Math.min(3, t - last.t)));
  }
  let low = 0, high = n - 1;
  if (t <= line[0].t) return line[0].v;
  while (high - low > 1) { const half = (low + high) >> 1; if (line[half].t <= t) low = half; else high = half; }
  const a = line[low], b = line[high];
  return a.v + (b.v - a.v) * Math.min(1, Math.max(0, (t - a.t) / (b.t - a.t || 1)));
}
export const softPace = (line, t) => (paceAt(line, t - .5) + 2 * paceAt(line, t) + paceAt(line, t + .5)) / 4;

// Did this heart follow this breath? breath(t): from 0 to 1. A heart may answer up to 3 seconds later.
// early: how many seconds before it may come. Only for the guide: many people breathe in before the guide does.
// like: from -1 to 1. low and high: its pace with empty and with full lungs, from the best straight fit.
export function follows(line, breath, from, to, early = 0) {
  let best = { like: -1, late: 0, low: NaN, high: NaN };
  if (!line.length || !(to - from >= 4) || to - from > 600) return best;
  const times = []; for (let t = from; t <= to; t += .25) times.push(t);
  const pace = times.map(t => softPace(line, t)), usual = mean(pace);
  for (let late = -early; late <= 3; late += .25) {
    const air = times.map(t => breath(t - late)), middle = mean(air), like = likeness(pace, air);
    if (!(like > best.like)) continue;
    let up = 0, across = 0; for (let i = 0; i < air.length; i++) { up += (air[i] - middle) * (pace[i] - usual); across += (air[i] - middle) ** 2; }
    const slope = across ? up / across : 0;
    best = { like, late, low: usual - slope * middle, high: usual + slope * (1 - middle) };
  }
  return best;
}

// The chest, as SmartSpectra sees it move, less than 0.1 s after it moved. The trace has no fixed size: a deep breath can be
// 20 times bigger than a quiet one. So it is measured against its own last breaths, from 0, empty, to 1, full.
// A breath deeper than those goes a little beyond, up to 0.2.
const LAST = 14; // seconds: longer than one slow breath
export class Chest {
  constructor() { this.clear(); }
  clear() { this.s = []; this.low = this.high = this.scaledAt = null; this.up = 1; }
  add(samples) {
    for (const p of samples) {
      if (!Number.isFinite(p.v) || p.t <= this.end) continue;
      if (p.t - this.end > 1) { this.s = []; this.low = this.high = null; } // the camera lost the chest: what comes now is a new trace
      this.s.push({ t: p.t, v: p.v });
    }
    while (this.s.length && this.s[0].t < this.end - 70) this.s.shift();
  }
  get end() { return this.s.at(-1)?.t ?? -Infinity; }
  // True while the camera sees the chest, and has seen it for some seconds
  sees(now) { return now - this.end < 1 && this.end - this.s[0].t > 6; }
  saw(from) { return this.s.length > 0 && this.s[0].t <= from; } // without a hole since then
  // Average of 0.4 s around a moment
  at(t) {
    const s = this.s; let low = 0, high = s.length, sum = 0, n = 0;
    while (low < high) { const half = (low + high) >> 1; if (s[half].t < t - .2) low = half + 1; else high = half; }
    for (; low < s.length && s[low].t <= t + .2; low++) { sum += s[low].v; n++; }
    return n ? sum / n : NaN;
  }
  size(from, to) { const v = this.s.filter(p => p.t > from && p.t <= to).map(p => p.v).sort((a, b) => a - b); return v.length < 60 ? null : [v[Math.floor(.03 * v.length)], v[Math.floor(.97 * v.length)]]; }
  // Call every frame, before level. The size grows at once with a deeper breath and shrinks slowly
  follow(now) {
    const size = this.size(now - LAST, now), dt = Math.min(.1, now - (this.scaledAt ?? now)); this.scaledAt = now;
    if (!size) return;
    const ease = (old, value, grows) => old === null ? value : old + (value - old) * (1 - Math.exp(-dt / (grows ? .25 : 3)));
    this.low = ease(this.low, size[0], size[0] < this.low); this.high = ease(this.high, size[1], size[1] > this.high);
  }
  measured(v, low, high) { if (!Number.isFinite(v)) return NaN; const x = high > low ? .5 + soften((v - low) / (high - low) - .5, .5, .2) : .5; return this.up > 0 ? x : 1 - x; }
  level(t) { return this.low === null ? NaN : this.measured(this.at(t), this.low, this.high); }
  // The breath of a whole round, measured with one size: a function of time
  during(from, to) { const [low, high] = this.size(from, to) ?? [0, 0]; return t => this.measured(this.at(t), low, high); }
  // The last seconds as a line for the waiting time, while the camera still looks for the pulse. False when there is too little to show
  draw(canvas, now, back = 14) {
    const c = canvas.getContext('2d'), { width: w, height: h } = canvas, seen = this.s.filter(p => p.t > now - back);
    c.clearRect(0, 0, w, h);
    if (seen.length < 90 || now - this.end > 2) return false;
    const values = seen.map(p => p.v).sort((a, b) => a - b), low = values[Math.floor(.02 * values.length)], span = values[Math.floor(.98 * values.length)] - low || 1;
    c.beginPath();
    for (const p of seen) c.lineTo(w * (1 - (now - p.t) / back), h * (.88 - .76 * Math.min(1.1, Math.max(-.1, (p.v - low) / span))));
    for (const [color, wide] of [['rgba(3, 0, 1, .55)', 9], ['rgb(190, 232, 255)', 4]]) { c.strokeStyle = color; c.lineWidth = wide; c.lineJoin = c.lineCap = 'round'; c.stroke(); }
    return seen.at(-1).t - seen[0].t > 5;
  }
  // Compares the chest with the guide. People breathe in up to 3 seconds before it, or 2 later. up: which way the trace goes with
  // a breath in. It is up, unless the trace fits the guide clearly better upside down.
  match(since, now) {
    const from = Math.max(since, now - 2 * BREATH), to = Math.min(now, this.end), times = [];
    let best = { like: 0, late: 0, up: 1 };
    if (!(to - from >= .9 * BREATH)) return best;
    for (let t = from; t <= to; t += .25) times.push(t);
    const chest = times.map(t => this.at(t)); if (chest.some(Number.isNaN)) return best;
    const fit = (first, last, up) => { let found = { like: 0, late: 0, up }; for (let late = first; late <= last; late += .25) { const like = up * likeness(chest, times.map(t => guideAt(t - late, since))); if (like > found.like) found = { like, late, up }; } return found; };
    best = fit(-3, 2, 1);
    const turned = fit(-1, 1.5, -1);
    return turned.like > Math.max(.8, best.like + .1) ? turned : best;
  }
}
