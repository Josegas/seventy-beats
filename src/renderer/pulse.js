// Your calm pulse against your pulse now, and a line that keeps what happened.
// After exercise a pulse can fall 35 per minute in 10 seconds, so a number alone would be missed.
const RISE = 12;    // beats per minute above calm that count as "faster"
const HOLD = 4;     // seconds in a row before saying so. A false reading of 3 seconds happened in a real ride
const CLEAR = 75;   // confidence of a clear reading
const TRAIL = 150;  // seconds the line keeps
const LOW = 50, HIGH = 130; // fixed scale: a small wobble must not look like a big change
const median = a => { const b = a.toSorted((x, y) => x - y), n = b.length; return (b[(n - 1) >> 1] + b[n >> 1]) / 2; };

export class Pulse {
  constructor() { this.clear(); }
  clear() { this.trail = []; this.trusted = []; this.calm = null; this.now = null; this.high = 0; this.clearest = 0; this.top = null; this.upAt = -Infinity; this.backAt = -Infinity; this.up = false; this.lift = 0; }

  // Call once per second with the pulse that is pushing, or null when nothing pushes: then the line has a hole.
  add(t, reading) {
    this.now = reading && reading.confidence >= 30 ? reading.v : null;
    this.trail.push({ t, v: this.now });
    while (this.trail[0].t < t - TRAIL) this.trail.shift();
    if (this.now === null) { this.high = this.clearest = 0; return; }
    const above = this.calm !== null && this.now >= this.calm + RISE;
    this.high = above ? this.high + 1 : 0;
    if (!above) this.clearest = 0;
    else if (reading.confidence >= CLEAR) this.clearest = Math.max(this.clearest, this.now);
    if (this.high >= HOLD && this.clearest) {
      if (!this.up) { this.up = true; this.upAt = t; this.peak = 0; }
      this.peak = Math.max(this.peak, this.clearest);
      this.top = Math.max(this.top ?? 0, this.peak);
    }
    if (this.up && this.now < this.calm + RISE / 2) { this.up = false; this.backAt = t; this.back = this.now; }
    if (above || this.up || reading.confidence < CLEAR) return; // calm is learned only from calm, clear readings
    this.trusted.push(this.now);
    if (this.trusted.length > 60) this.trusted.shift();
    if (this.trusted.length >= 5) this.calm = median(this.trusted);
  }

  // From 0, calm, to 1, about 30 per minute faster. It moves smoothly; call every frame.
  ease(dt) {
    const goal = this.now === null || this.calm === null ? 0 : Math.min(1, Math.max(0, (this.now - this.calm - 5) / 25));
    this.lift += (goal - this.lift) * (1 - Math.exp(-dt / .8));
    return this.lift;
  }

  // whose: "Your", "Their" in a ride of someone else, "The" for a simulated heart
  words(t, whose = 'Your') {
    if (this.now !== null && this.up && t - this.upAt < 8) return `${whose} pulse went up: ${Math.round(this.calm)} → ${Math.round(this.peak)}. So did the ride.`;
    if (this.now !== null && !this.up && t - this.backAt < 6) return `Calming down: ${Math.round(this.peak)} → ${Math.round(this.back)}.`;
    return '';
  }
  summary(whose = 'Your') { return this.top === null ? '' : `${whose} pulse: ${Math.round(this.calm)} when calm, ${Math.round(this.top)} at its highest. `; }
}

export function drawTrail(canvas, { trail, calm }, t) {
  const c = canvas.getContext('2d'), { width: w, height: h } = canvas;
  const x = at => w - 8 - (t - at) / TRAIL * (w - 16), y = v => h - 6 - (Math.min(HIGH, Math.max(LOW, v)) - LOW) / (HIGH - LOW) * (h - 12);
  c.clearRect(0, 0, w, h);
  if (calm !== null) {
    c.strokeStyle = 'rgba(246, 231, 218, .4)'; c.lineWidth = 2; c.setLineDash([6, 8]);
    c.beginPath(); c.moveTo(0, y(calm)); c.lineTo(w, y(calm)); c.stroke(); c.setLineDash([]);
  }
  c.strokeStyle = c.fillStyle = '#ffc34d'; c.lineWidth = 4; c.lineJoin = c.lineCap = 'round';
  c.beginPath();
  let pen = false;
  for (const p of trail) { if (p.v === null) { pen = false; continue; } if (pen) c.lineTo(x(p.t), y(p.v)); else c.moveTo(x(p.t), y(p.v)); pen = true; }
  c.stroke();
  const last = trail.at(-1);
  if (last && last.v !== null) { c.beginPath(); c.arc(x(last.t), y(last.v), 7, 0, 7); c.fill(); }
}
