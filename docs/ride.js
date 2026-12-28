// Joins the camera's numbers with the beat clock and decides what the screen may honestly say.
// Live and replay both go through here, so a replay behaves like the ride it came from.
import { BeatClock } from './beat-clock.js';
import { LiveReading } from './live.js';
import { VALIDATION } from './words.js';

const NO_FACE = 1;
export const FINDING = 'Hold still. Finding your heart…';
export const DIM = 'The light is weak. With a lamp in front of you I read you better.';
export const UNSURE = 'Too dark to be sure of your pulse. Bring a lamp closer.';
export const MORE = 'No pulse yet. Put more light on your face.', STILL = 'No pulse yet. Your light is fine: rest your head and keep still.';
const ENOUGH = 80; // brightness of the face. Above this, more light is not the answer
export const JUMPED = 'The pulse reading jumped, so I stopped. Hold still.';

// The camera's wave peaks about 0.25 s after the moment you feel in your neck: a pulse takes about 0.2 s from its first
// rise to its top, and the camera and the screen add a little. So each push goes out this many seconds before the peak.
export const LEAD = .25;

// SmartSpectra's reading sometimes jumps, from 71 to 90 per minute in a few seconds, while a pulse oximeter stays at 72.
// Its confidence can stay at 100, so the app compares each reading with the ones before it.
// Only upwards: the jumps went up, and a heart that rests after exercise really does fall this fast.
const JUMP = 10;     // beats per minute above the usual pace that are not believed
const RECENT = 20;   // seconds of trusted readings that make the usual pace
const PATIENCE = 60; // a new pace that lasts this many seconds is believed after all
const median = a => { const b = a.toSorted((x, y) => x - y), n = b.length; return (b[(n - 1) >> 1] + b[n >> 1]) / 2; };

export class Ride {
  constructor({ lead = LEAD } = {}) { this.lead = lead; this.clear(0); }

  clear(now) {
    this.reading = new LiveReading();
    this.reading.clear(now);
    this.clock = new BeatClock({ lead: this.lead });
    this.first = null; this.last = -Infinity;
    this.sure = false; this.sureAt = now; this.doubtAt = null; this.breathing = false;
    this.forget();
  }

  // After the signal is lost the pulse may really be another, for example after squats
  forget() { this.usual = []; this.jumpedAt = null; }

  // Is this reading a jump above the usual pace?
  judge({ t, v, confidence }) {
    const far = this.usual.length >= 5 && v - median(this.usual.map(r => r.v)) > (this.breathing ? 2 : 1) * JUMP; // slow breaths really move a pulse this much
    if (far && t - (this.jumpedAt ??= t) < PATIENCE) return;
    if (far) this.usual = [];
    this.jumpedAt = null;
    if (confidence >= 75) this.usual = [...this.usual.filter(r => r.t > t - RECENT), { t, v }];
  }

  // now: seconds since 1970, the clock the SDK timestamps use
  take(message, now) {
    this.reading.take(message, now);
    if (message.type !== 'pulse' || this.reading.code === NO_FACE) return;
    if (Math.abs(this.reading.delay) > 10) return; // the SDK's clock is not this computer's clock: no guess is safe
    for (const r of message.rate) {
      const before = this.jumpedAt;
      this.judge(r);
      if (before === null && this.jumpedAt !== null) this.clock.drop();
      this.clock.addRate({ t: r.t, bpm: r.v, confidence: r.confidence });
    }
    if (message.wave.length) this.clock.addWave(message.wave.map(p => ({ t: p.t, v: p.v })), now);
  }

  // Call every frame. True on the frame where the heart should push.
  tick(now) {
    const c = this.clock, r = this.reading;
    if (now - r.waveAt > 3 || now - r.rateAt > 5 || (r.code === NO_FACE && now - r.codeAt > .5)) { if (c.next !== null) c.drop(); this.forget(); return false; }
    if (this.jumpedAt !== null || r.unsure) return false; // better no push than one that is not a heartbeat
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

  // The pushes can be felt from now on. Before this the app was showing something else
  begin(now) { this.first = now; }

  // True while the camera sees each heartbeat. Slow breaths change the pace all the time, so this does not ask for a steady one
  seeing(now) {
    const c = this.clock, last = c.known.at(-1);
    return this.jumpedAt === null && !this.reading.unsure && this.reading.code !== NO_FACE && now - this.reading.waveAt < 1.5 && c.confidence >= 50 && now - last < this.reading.delay + 2.2;
  }

  // True while heartbeats are pushing
  riding(now) { return this.clock.next !== null && now - this.last < 3; }

  caption(now) {
    const r = this.reading, words = VALIDATION[r.trouble(now)]?.[1];
    if (words) return words;
    if (this.jumpedAt !== null) return JUMPED;
    if (r.unsure) return r.lately.length > 2 ? UNSURE : DIM; // the first two readings say little
    if (!this.riding(now)) return r.weak && r.steady(now) > 3 ? DIM : Math.min(now - this.last, r.steady(now)) > 25 ? r.light > ENOUGH ? STILL : MORE : FINDING;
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
