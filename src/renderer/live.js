// What the camera says right now. Only numbers arrive here, and nothing in this file makes a number up.
export class LiveReading {
  constructor() { this.clear(0); }
  clear(now) {
    this.started = now; this.fps = null; this.code = null; this.codeAt = now; this.rate = null; this.rateAt = -Infinity;
    this.wave = []; this.waveAt = -Infinity; this.delay = null; this.firstPulse = null; this.clockGap = null;
  }
  // now: seconds since 1970 on this window's clock, the same clock as the SDK timestamps
  take(message, now) {
    if (message.type === 'camera') this.fps = message.fps;
    if (message.type === 'validation' && message.code !== this.code) { this.code = message.code; this.codeAt = now; }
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
