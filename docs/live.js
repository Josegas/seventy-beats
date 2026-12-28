// What the camera says right now. Only numbers arrive here, and nothing in this file makes a number up.
const OK = 0, NO_FACE = 1, TOO_DARK = 5, NO_SHOULDERS = 7, TOO_HIGH = 15;
export const PLACE = new Set([3, 4, 7, 13, 14, 15, 16]); // the face is not where SmartSpectra wants it
const WEAK = 30; // brightness of the face, from 0 to 255
const CLEAR = 55, KEEP = 45; // confidence, from 0 to 100, of the last 5 readings together: to believe them, and to go on believing

export class LiveReading {
  constructor() { this.clear(0); }
  clear(now) {
    this.started = now; this.fps = null; this.code = null; this.codeAt = now; this.codes = []; this.said = OK; this.saidAt = now; this.rate = null; this.rates = []; this.rateAt = -Infinity;
    this.light = null; this.detail = null; this.toldDark = null; this.lately = []; this.believed = false;
    this.wave = []; this.waveAt = -Infinity; this.delay = null; this.firstPulse = null; this.clockGap = null;
  }
  // now: seconds since 1970 on this window's clock, the same clock as the SDK timestamps
  take(message, now) {
    if (message.type === 'camera') { this.fps = message.fps ?? this.fps; this.light = message.light ?? this.light; this.detail = message.detail ?? null; }
    if (message.type === 'validation' && message.code !== this.code) {
      this.code = message.code; this.codeAt = now;
      this.codes.push({ t: now, code: message.code });
      while (this.codes[1]?.t < now - 30) this.codes.shift();
    }
    if (message.type !== 'pulse') return;
    this.clockGap = now - message.now;
    if (message.rate.length) {
      this.lately = [...this.lately, ...message.rate.map(r => r.confidence)].slice(-5);
      const together = this.lately.reduce((a, b) => a + b) / this.lately.length;
      this.believed = this.believed ? together >= KEEP : this.lately.length > 2 && together >= CLEAR;
    }
    this.rates.push(...message.rate.map(r => ({ ...r, at: now })));
    while (this.rates[0]?.at < now - 1.2) this.rates.shift();
    if (message.rate.length) { this.rate = message.rate.at(-1); this.rateAt = now; this.firstPulse ??= now - this.started; }
    const newest = this.wave.at(-1)?.t ?? -Infinity, fresh = message.wave.filter(p => p.t > newest);
    if (fresh.length) {
      this.wave.push(...fresh);
      this.waveAt = now;
      this.delay = now - fresh.at(-1).t;
      while (this.wave[0].t < this.wave.at(-1).t - 10) this.wave.shift();
    }
  }
  fresh(now) { return now - this.rateAt < 3; }
  // The clearest reading of the last second: right after exercise, clear and unclear ones arrive mixed
  clearest(now) { return this.rates.filter(r => r.at > now - 1.2).sort((a, b) => b.confidence - a.confidence)[0] ?? this.rate; }

  // Seconds since the last trouble. SmartSpectra starts over after any slip: one of 0.04 s cost 12 s in a real ride.
  steady(now) { return this.code === OK ? now - this.codeAt : 0; }

  get weak() { return this.light !== null && this.light < WEAK; }
  // Little light, or SmartSpectra said "too dark" a moment ago: it may read, but not so well
  dim(now) { return this.weak || this.toldDark !== null && now - this.toldDark < 20; }

  // Almost dark, and SmartSpectra is not sure. With a tenth of the light it said 75 to 102 for a heart at 73, so these are not believed
  get unsure() { return this.weak && this.lately.length > 0 && !this.believed; }

  // Seconds that each kind of trouble lasted, looking back this far
  troubles(now, back) {
    const time = new Map();
    this.codes.forEach(({ t, code }, i) => {
      const lasted = (this.codes[i + 1]?.t ?? now) - Math.max(t, now - back);
      if (code !== OK && lasted > 0) time.set(code, (time.get(code) ?? 0) + lasted);
    });
    return time;
  }

  // The one trouble worth telling, as a code. The camera changes its mind several times per second, so this takes the
  // most common one of the last 2 seconds and keeps it for 2 more, or nobody could read it.
  trouble(now) {
    if (now - this.saidAt < 2) return this.said;
    // The app solves a bad place by itself, in about one second (see framing.js). People hear about it only when that failed
    const recent = [...this.troubles(now, 2)], misplaced = recent.reduce((sum, [code, lasted]) => sum + PLACE.has(code) * lasted, 0);
    let worst = recent.filter(([code]) => misplaced > 1.7 || !PLACE.has(code)).sort((a, b) => b[1] - a[1])[0]?.[0] ?? OK;
    // Too high and no shoulders, one after the other: the person is too close. Only moving back solves both.
    if (worst === TOO_HIGH && this.troubles(now, 10).has(NO_SHOULDERS)) worst = NO_SHOULDERS;
    // The first pictures arrive before SmartSpectra has looked for a face, so "I can’t see your face" waits a moment
    if (worst === NO_FACE && this.said === OK && now - this.started < 5) worst = OK;
    if (worst !== this.said) { if (this.said === TOO_DARK) this.toldDark = now; this.said = worst; this.saidAt = now; }
    return worst;
  }
}

export function drawWave(canvas, wave) {
  const c = canvas.getContext('2d'), { width: w, height: h } = canvas;
  c.clearRect(0, 0, w, h);
  if (wave.length < 2) return;
  const end = wave.at(-1).t, seen = wave.filter(p => p.t > end - 8), values = seen.map(p => p.v);
  const low = Math.min(...values), span = Math.max(...values) - low || 1;
  c.strokeStyle = '#ffc34d'; c.lineWidth = 2; c.beginPath();
  for (const p of seen) c.lineTo(w * (1 - (end - p.t) / 8), h - 5 - (h - 10) * (p.v - low) / span);
  c.stroke();
}
