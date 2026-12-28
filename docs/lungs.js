// In the lungs there is nothing to guess: here you move your own heart.
// Breathe in and your heart speeds up: your light climbs. Breathe out and it slows down: your light sinks.
// The light is drawn only from beats that were really measured, a moment after they happened.
import { BREATH, guideAt, breathingIn, paceAt, softPace, paceLine, follows, likeness, soften } from './breath.js';
import { flash } from './two-hearts.js';

const ENOUGH_BREATHS = [2, 3]; // two breaths, and a third one if the heart did not clearly follow them
const PATIENCE = 3;             // seconds with an unclear pulse before the line goes out
const WAITING = 60;             // then the lungs wait this long for it. SmartSpectra needs about 25 seconds to find it again
export const REVEAL = 8;        // seconds
const BACK = 2 * BREATH;        // the last seconds, to know how high is high for this heart
const ENOUGH = 8;               // seconds of heartbeats before the light can begin
const EARLY = 3;                // seconds that a person may breathe in before the guide
const SMALL = 3.5;              // beats per minute: a smaller wave than this is not made to look big

const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const smooth = x => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
// The beats after the last hole of the signal
const whole = beats => { const i = beats.findLastIndex((t, k) => k && t - beats[k - 1] > 3); return i > 0 ? beats.slice(i) : beats; };
// A heart that ignores the breath can look like it by chance, and the less was measured, the easier. So a short round must fit better
const clearWave = ({ like, low, high, measured, own }) => high - low >= 5 && like >= (measured < 1.8 * BREATH ? .9 : measured < 2.8 * BREATH ? .8 : .7) + (own ? 0 : .05);

export class Lungs {
  // weights: how much the pace is softened, see paceLine()
  constructor() { this.weights = undefined; this.clear(); }
  clear() { this.phase = 'off'; this.rounds = []; this.lost = false; this.beats = []; this.line = []; }

  // off, waiting: for a clear pulse, breathing, and reveal
  get on() { return this.phase !== 'off'; }
  get breathing() { return this.phase === 'breathing'; }
  get waiting() { return this.phase === 'waiting'; }
  breathed(now) { return this.breathing && now - this.from >= BREATH; }

  // You arrive. now: seconds on the SDK's clock. mine: your beats. end: the camera has seen your heart until this moment
  enter(now, mine, end, clear) { this.cameAt = now; if (clear && this.enough(mine, end)) this.open(now, mine, end); else this.wait(now); }
  enough(mine, end) { const beats = whole(mine); return Number.isFinite(end) && beats.length > 8 && end - beats[0] > ENOUGH; }
  // Without a clear pulse there is no line, but you can breathe: the guide goes on
  wait(now) {
    if (!this.on) { this.from = now + 1.5; this.late = 1.5; this.beats = []; this.line = []; this.usual = undefined; }
    this.lost = this.breathing; this.phase = 'waiting'; this.waitingAt = now; this.clearAt = null; this.at = now;
  }
  // guide: when the first breath begins, and in a saved ride also the end of that round
  open(now, mine, end, guide) {
    if (!this.on) this.cameAt = now;
    this.phase = 'breathing'; this.since = now; this.from = guide?.from ?? now + 1.5; this.until = guide?.until ?? null; this.asked = 0;
    this.unclear = null; this.end = end; this.late = Math.max(.4, now - end + .35); this.usual = undefined;
    this.tick(now, mine, end, true);
  }

  // Call every frame. clear: the pulse can be trusted now. breath: the one to compare the heart with, see look().
  // What happens by itself: 'told' (the round ends with its result), 'done' (it was shown), 'lost' (the pulse is gone), 'back', and 'cancelled' (it did not come back)
  tick(now, mine, end, clear, breath) {
    if (!this.on) return null;
    const dt = Math.min(.1, now - (this.at ?? now)); this.at = now;
    if (this.waiting) {
      if (!clear) this.clearAt = null;
      else if (now - (this.clearAt ??= now) > 1 && this.enough(mine, end)) { this.open(now, mine, end, { from: this.from + BREATH * Math.max(0, Math.ceil((now + .3 - this.from) / BREATH)) }); return 'back'; }
      if (now - this.waitingAt < WAITING) return null;
      this.phase = 'off';
      return 'cancelled';
    }
    if (Number.isFinite(end)) this.end = end; else end = this.end; // when the signal is lost, what was measured stays as it is
    this.follow(whole(mine).filter(t => t <= end && t > now - 4 * BREATH), end, dt);
    if (this.phase === 'reveal') { if (now - this.toldAt < REVEAL) return null; this.phase = 'off'; return 'done'; }
    if (clear) this.unclear = null;
    else if (now - (this.unclear ??= now) > PATIENCE) { this.wait(now); return 'lost'; }
    // The breath of this moment is measured about a second later, so the result waits for it
    const over = this.until ? now > this.until : now > this.from + ENOUGH_BREATHS[this.asked] * BREATH + this.late;
    if (!over) return null;
    const round = this.look(breath);
    if (!this.until && !round.clear && ++this.asked < ENOUGH_BREATHS.length) return null;
    this.rounds.push(round); this.round = round; this.phase = 'reveal'; this.toldAt = now;
    return 'told';
  }
  // The pace of the heart as a line, and how big its waves are
  follow(beats, end, dt) {
    this.beats = beats; this.line = paceLine(beats, this.weights);
    const seen = [], from = Math.max(this.line[0]?.t ?? end, end - BACK);
    for (let k = 0; from + k / 2 <= end - .4; k++) seen.push(paceAt(this.line, from + k / 2));
    if (seen.length < 6) return;
    const usual = mean(seen), size = Math.max(SMALL, 1.45 * Math.sqrt(mean(seen.map(v => (v - usual) ** 2))));
    if (this.usual === undefined) { this.usual = usual; this.size = size; }
    const k = 1 - Math.exp(-dt / (size > this.size ? .5 : 2)); // a wave that grows is followed faster
    this.usual += (usual - this.usual) * k; this.size += (size - this.size) * k;
  }

  // Where the light is, from -1, its slowest, to 1, its fastest
  height(t) { return this.usual === undefined || !this.line.length ? 0 : soften((softPace(this.line, t) - this.usual) / this.size, 1, .7); }
  // The pace that was measured last, in beats per minute. Never a predicted one
  pace() { return this.line.length ? softPace(this.line, this.line.at(-1).t) : NaN; }

  // The guide: 1 with full lungs. After the result it goes on until the round goes away
  air(now) { return guideAt(now, this.from) * (this.phase === 'reveal' ? smooth((REVEAL - (now - this.toldAt)) / 1.6) : 1); }

  // How your heart followed your breath in this round. The first 1.5 seconds belong to the breath before.
  // breath: {at, own}. at(t): from 0 to 1. own: it is your own breath, seen by the camera, and not only the guide
  look(breath = { at: t => guideAt(t, this.from), own: false }) {
    const from = this.from + 1.5, to = this.end - .4, fit = follows(this.line, breath.at, from, to, breath.own ? 0 : EARLY);
    let breaths = 0, count = 0;
    for (let start = from; start + BREATH <= to + 2; start += BREATH) {
      const times = Array.from({ length: 4 * BREATH }, (_, i) => start + i / 4).filter(t => t <= to);
      breaths++;
      if (likeness(times.map(t => softPace(this.line, t)), times.map(t => breath.at(t - fit.late))) >= .5) count++;
    }
    const paces = []; for (let t = from; t <= to; t += .25) paces.push(softPace(this.line, t));
    const round = { seconds: this.at - this.since, own: breath.own, measured: to - from, ...fit, breaths, count, slowest: Math.min(...paces), fastest: Math.max(...paces) };
    return { ...round, clear: clearWave(round) };
  }

  // What the scene draws: one light, that flashes with your beats. null outside of a round
  lights(now) {
    if (!this.on) return null;
    const last = this.beats.findLast(t => t + this.late <= now), told = this.phase === 'reveal' ? now - this.toldAt : -1;
    const lines = this.waiting ? 1 - smooth((now - this.waitingAt) / .8) : smooth((now - this.since) / 1.6), apart = told > REVEAL - 1.6 ? smooth((REVEAL - told) / 1.6) : smooth((now - this.cameAt) / 1.6);
    return { mine: last === undefined ? 0 : flash(now - this.late - last), other: 0, side: 1, shown: 0, lines, apart, up: this.height(now) * lines * apart, otherUp: 0 };
  }
  // How high the beats are that should sound now. Call once per frame
  sounds(now) {
    const from = this.heardAt ?? now; this.heardAt = now;
    return this.on ? this.beats.filter(t => t + this.late > from && t + this.late <= now && now - from < .5).map(t => this.height(t)) : [];
  }
}

// whose: "Your", "Their" in a ride of someone else, "The" for a simulated heart
const own = { Your: ['your heart', 'your'], Their: ['their heart', 'their'], The: ['the simulated heart', 'the'] };
// What happens now. t: seconds since the first breath in began
// breath: what moves the walls. live: your chest right now, saved: the chest in a saved ride, guide: the camera does not see it
export function breatheWords(t, whose = 'Your', breath = 'guide') {
  const [heart, its] = own[whose], inward = breathingIn(Math.max(0, t), 0), walls = breath === 'guide' ? 'The walls show how to breathe.' : `The walls open with ${its} real breath${breath === 'live' ? ', seen by the camera' : ''}.`;
  return [inward ? `Breathing in speeds ${heart} up. Watch the light climb.` : `Breathing out slows ${heart} down. Watch the light sink.`, t < BREATH ? walls : 'The light answers a moment later.'];
}
// While there is no clear pulse. lost: there was one before. trouble: what the camera needs, in words, or nothing
export function waitWords(lost, trouble, whose = 'Your', breath = 'guide') {
  const title = whose === 'The' ? 'The simulated heart stopped.' : !lost ? 'Breathe slowly, with these words.' : breath === 'live' ? 'I lost your pulse, but I still see your breath.' : `I lost ${own[whose][1]} pulse.`;
  return [title, trouble || (whose === 'The' ? 'Press 1 to start it again.' : lost ? 'Keep breathing, and hold still. It takes about 25 seconds to find it again.' : 'I am looking for a clear pulse. Hold still.')];
}
export function toldWords({ clear, low, high, slowest, fastest }, whose = 'Your') {
  const [heart, its] = own[whose];
  if (!clear) return [Number.isFinite(slowest) && fastest - slowest >= 3 ? `${heart[0].toUpperCase()}${heart.slice(1)} went between ${Math.round(slowest)} and ${Math.round(fastest)} beats per minute.` : `${heart[0].toUpperCase()}${heart.slice(1)} kept its pace.`, `This time it did not clearly follow ${its} breath. That is common. Slower breaths help.`];
  return [whose === 'Your' ? 'You just moved your own heart with your breath.' : whose === 'Their' ? 'They moved their own heart with their breath.' : 'The simulated heart followed the breath.', `Breathing in took it from about ${Math.round(low)} to ${Math.round(high)} beats per minute.`];
}
// For the end of the ride
export function breathsWords(rounds, whose = 'Your') {
  const best = rounds.filter(r => r.clear).sort((a, b) => (b.high - b.low) - (a.high - a.low))[0];
  return best ? `Breathing in took ${own[whose][0]} from about ${Math.round(best.low)} to ${Math.round(best.high)} beats per minute. ` : '';
}
