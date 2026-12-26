// Joins the camera's numbers with the beat clock and decides what the screen may honestly say.
// Live and replay both go through here, so a replay behaves like the ride it came from.
import { BeatClock } from './beat-clock.js';
import { LiveReading } from './live.js';
import { VALIDATION } from './words.js';

const NO_FACE = 1;
export const FINDING = 'Hold still. Finding your heart…';

export class Ride {
  constructor({ lead = 0 } = {}) { this.lead = lead; this.clear(0); }

  clear(now) {
    this.reading = new LiveReading();
    this.reading.clear(now);
    this.clock = new BeatClock({ lead: this.lead });
    this.first = null; this.last = -Infinity;
    this.sure = false; this.sureAt = now; this.doubtAt = null;
  }

  // now: seconds since 1970, the clock the SDK timestamps use
  take(message, now) {
    this.reading.take(message, now);
    if (message.type !== 'pulse' || this.reading.code === NO_FACE) return;
    if (Math.abs(this.reading.delay) > 10) return; // the SDK's clock is not this computer's clock: no guess is safe
    for (const r of message.rate) this.clock.addRate({ t: r.t, bpm: r.v, confidence: r.confidence });
    if (message.wave.length) this.clock.addWave(message.wave.map(p => ({ t: p.t, v: p.v })), now);
  }

  // Call every frame. True on the frame where the heart should push.
  tick(now) {
    const c = this.clock, r = this.reading;
    if (now - r.waveAt > 3 || now - r.rateAt > 5 || (r.code === NO_FACE && now - r.codeAt > .5)) { if (c.next !== null) c.drop(); return false; }
    // After a frozen window, skip the beats that were missed. Never play them in a burst.
    if (c.next !== null && now - c.next > .3) c.next += Math.ceil((now - c.next) / c.period) * c.period;
    // "Sure" takes 2 steady seconds to win and 1 to lose, so the text does not flicker
    if (c.proven === this.sure) this.doubtAt = null;
    else if (now - (this.doubtAt ??= now) > (c.proven ? 2 : 1)) { this.sure = c.proven; this.sureAt = now; this.doubtAt = null; }
    if (!c.tick(now)) return false;
    if (now - this.last > 3) this.first = now;
    this.last = now;
    return true;
  }

  // True while heartbeats are pushing
  riding(now) { return this.clock.next !== null && now - this.last < 3; }

  caption(now) {
    const r = this.reading, words = VALIDATION[r.trouble(now)]?.[1];
    if (words) return words;
    if (!this.riding(now)) return Math.min(now - this.last, r.steady(now)) > 25 ? 'No pulse yet. Put more light on your face.' : FINDING;
    if (now - this.first < 3) return '';
    if (!this.sure) return 'Following your pulse rate.';
    return now - Math.max(this.sureAt, this.first + 3) < 8 ? 'Every push is your heartbeat.' : '';
  }

  // Only pushes made on a clear pulse are scored. The others are counted apart, not hidden.
  score() {
    const s = this.clock.score();
    return { ...s, medianMs: s.pushes ? s.medianMs : null, followed: this.clock.fired.filter(f => !f.locked).length };
  }
}

export function scoreWords({ pushes, onTime, followed }) {
  const rest = followed ? ` ${followed} more only followed your pulse rate.` : '';
  if (!pushes) return `No clear heartbeat to score this time.${rest}`;
  return `${pushes} pushes on a clear pulse. ${onTime} landed within 150 ms of a heartbeat the camera saw.${rest}`;
}
