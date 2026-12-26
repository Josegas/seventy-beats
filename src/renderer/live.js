// What the camera says right now. Only numbers arrive here, and nothing in this file makes a number up.
const OK = 0, NO_SHOULDERS = 7, TOO_HIGH = 15;

export class LiveReading {
  constructor() { this.clear(0); }
  clear(now) {
    this.started = now; this.fps = null; this.code = null; this.codeAt = now; this.codes = []; this.said = OK; this.saidAt = now; this.rate = null; this.rateAt = -Infinity;
    this.wave = []; this.waveAt = -Infinity; this.delay = null; this.firstPulse = null; this.clockGap = null;
  }
  // now: seconds since 1970 on this window's clock, the same clock as the SDK timestamps
  take(message, now) {
    if (message.type === 'camera') this.fps = message.fps;
    if (message.type === 'validation' && message.code !== this.code) {
      this.code = message.code; this.codeAt = now;
      this.codes.push({ t: now, code: message.code });
      while (this.codes[1]?.t < now - 30) this.codes.shift();
    }
    if (message.type !== 'pulse') return;
    this.clockGap = now - message.now;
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

  // Seconds in a row without trouble. Slips under 0.3 s are the detector, not the person.
  steady(now) {
    let since = now;
    for (let i = this.codes.length - 1; i >= 0; i--) {
      const { t, code } = this.codes[i];
      if (code === OK) since = t; else if ((this.codes[i + 1]?.t ?? now) - t > .3) break;
    }
    return now - since;
  }

  // Seconds that each kind of trouble lasted, looking back this far
  troubles(now, back) {
    const time = new Map();
    this.codes.forEach(({ t, code }, i) => {
      const lasted = (this.codes[i + 1]?.t ?? now) - Math.max(t, now - back);
      if (code !== OK && lasted > 0) time.set(code, (time.get(code) ?? 0) + lasted);
    });
    return time;
  }

  // The one trouble worth telling, as a code. The camera changes its mind several times per second, so this takes
  // the most common one of the last 3 seconds and keeps it for 2, or nobody could read it. Good news takes half a second.
  trouble(now) {
    if (this.code === OK ? now - this.codeAt < .5 : now - this.saidAt < 2) return this.said;
    const time = this.troubles(now, 3), total = [...time.values()].reduce((a, b) => a + b, 0);
    let worst = this.code === OK || total < 1 ? OK : [...time].sort((a, b) => b[1] - a[1])[0][0];
    // Too high and no shoulders, one after the other: the person is too close. Only moving back solves both.
    if (worst === TOO_HIGH && this.troubles(now, 10).get(NO_SHOULDERS) > .3) worst = NO_SHOULDERS;
    if (worst !== this.said) { this.said = worst; this.saidAt = now; }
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
