// In the lungs there are two hearts again, and this time only your breath can tell which one is you.
// Breathe in and your heart speeds up: your light climbs. Breathe out and it sinks. The stranger's light moves by itself.
// Both lights are drawn in the same way, from beats that were really measured, and equally late.
import { AT_REST, SLOW } from './strangers.js';
import { BREATH, guideAt, breathingIn, paceAt, softPace, paceLine, follows, likeness, soften } from './breath.js';
import { flash } from './two-hearts.js';

export const LEVELS = [AT_REST, SLOW.far, SLOW.near];
export const READY = BREATH;    // one whole breath before an answer counts
const FAIR = .4;                // the answer opens when your heart fits your breath this much better than the stranger's does
const ANYWAY = 3 * BREATH;      // or after three breaths
const LONGEST = 5 * BREATH;     // then the round tells the answer by itself
const PATIENCE = 3;             // seconds with an unclear pulse before the lights go out
const WAITING = 60;             // then the lungs wait this long for it. SmartSpectra needs about 25 seconds to find it again
export const REVEAL = 8;        // seconds
const BACK = 2 * BREATH;        // how much past the lights already have when they appear
const ENOUGH = 8;               // seconds of heartbeats before a round can begin
const EARLY = 3;                // seconds that a person may breathe in before the guide
const SMALL = 3.5;              // beats per minute: a smaller wave than this is not made to look big
const ROUGH = .018;             // seconds. The camera places each beat this well, so the stranger's beats get the same error

const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const median = a => a.toSorted((x, y) => x - y)[a.length >> 1];
const smooth = x => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
// The beats after the last hole of the signal
const whole = beats => { const i = beats.findLastIndex((t, k) => k && t - beats[k - 1] > 3); return i > 0 ? beats.slice(i) : beats; };

export class Lungs {
  constructor(random = Math.random) { this.random = random; this.clear(); }
  clear() { this.phase = 'off'; this.rounds = []; this.level = 0; this.lost = false; }

  // off, waiting: for a clear pulse, choosing, and reveal
  get on() { return this.phase !== 'off'; }
  get choosing() { return this.phase === 'choosing'; }
  get waiting() { return this.phase === 'waiting'; }
  breathed(now) { return this.choosing && now - this.from >= READY; }
  // Before that the lines cannot tell you, and a guess is no game. It never says which one is yours
  ready(now) { return this.breathed(now) && (this.fair || now - this.from >= ANYWAY); }
  judge(breath) { const { like, strangerLike } = this.look(breath); this.fair ||= like > .6 && like - strangerLike > FAIR; }

  // You arrive. now: seconds on the SDK's clock. mine: your beats. end: the camera has seen your heart until this moment
  enter(now, mine, end, clear) { this.partedAt = now; if (clear && this.enough(mine, end)) this.open(now, mine, end); else this.wait(now); }
  enough(mine, end) { const beats = whole(mine); return Number.isFinite(end) && beats.length > 8 && end - beats[0] > ENOUGH; }
  // Without a clear pulse there is no round, but you can breathe: the guide goes on
  wait(now) {
    if (!this.on) { this.from = now + 1.5; this.hearts = [{}, {}].map(() => ({ beats: [], line: [] })); this.late = 1.5; this.side = 1; }
    this.lost = this.choosing; this.phase = 'waiting'; this.waitingAt = now; this.clearAt = null; this.at = now;
  }
  // guide: when the first breath begins, and in a saved ride also the end of that round
  open(now, mine, end, guide) {
    const last = whole(mine).slice(-17), gaps = last.slice(1).map((t, i) => t - last[i]);
    if (!this.on) this.partedAt = now;
    this.phase = 'choosing'; this.since = now; this.from = guide?.from ?? now + 1.5; this.until = guide?.until ?? this.from + LONGEST; this.unclear = null; this.fair = false; this.end = end; this.late = Math.max(.4, now - end + .35);
    this.side = this.random() < .5 ? -1 : 1; // where your light goes: -1 left, 1 right
    this.stranger = this.invite(now, median(gaps));
    this.hearts = [{}, {}];
    this.tick(now, mine, end, true);
  }

  // A real rhythm at your average pace, from a moment where it does not breathe with the guide by chance. The first ones fit it the least
  invite(now, pace) {
    const people = Object.values(LEVELS[this.level]), many = Math.min(400, Math.ceil((BACK + LONGEST + REVEAL + 6) / pace));
    let best = null;
    for (let i = 0; i < 16 && !(this.level && best?.like < .3); i++) {
      const gaps = people[Math.floor(this.random() * people.length)], first = Math.floor(this.random() * Math.max(1, gaps.length - many)), usual = mean(gaps);
      let t = now - BACK - this.random() * pace; const beats = [t];
      for (let k = 0; k < many; k++) beats.push((t += gaps[(first + k) % gaps.length] * pace / usual) + ROUGH * this.chance());
      const { like } = follows(paceLine(beats), x => guideAt(x, this.from), this.from + 1, this.from + 3 * BREATH, EARLY);
      if (!best || like < best.like) best = { beats, like };
    }
    return best.beats;
  }

  chance() { return Math.sqrt(-2 * Math.log(1 - this.random())) * Math.cos(2 * Math.PI * this.random()); } // around 0, most often within 1

  // Call every frame. clear: the pulse can be trusted now. What happens in a round by itself:
  // 'late' (no answer in time), 'done' (the answer was shown), 'lost' (the pulse is gone), 'back', and 'cancelled' (it did not come back)
  tick(now, mine, end, clear) {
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
    const mineNow = whole(mine), start = mineNow[0]; // both lines begin after the last hole, or the hole would tell which one is you
    [mineNow, this.stranger].forEach((all, i) => {
      const h = this.hearts[i]; h.beats = all.filter(t => t <= end && t > now - 4 * BREATH && !(t < start));
      h.line = paceLine(h.beats);
      const seen = [], from = Math.max(h.line[0]?.t ?? end, end - BACK);
      for (let k = 0; from + k / 2 <= end - .4; k++) seen.push(paceAt(h.line, from + k / 2));
      if (seen.length < 6) return;
      const usual = mean(seen), size = Math.max(SMALL, 1.45 * Math.sqrt(mean(seen.map(v => (v - usual) ** 2)))), ease = seconds => h.usual === undefined ? 1 : 1 - Math.exp(-dt / seconds), k = ease(size > h.size ? .5 : 2);
      h.usual = (h.usual ?? usual) + (usual - (h.usual ?? usual)) * k; h.size = (h.size ?? size) + (size - (h.size ?? size)) * k; // a wave that grows is followed faster
    });
    if (this.phase === 'reveal') { if (now - this.toldAt < REVEAL) return null; this.phase = 'off'; return 'done'; }
    if (clear) this.unclear = null;
    else if (now - (this.unclear ??= now) > PATIENCE) { this.wait(now); return 'lost'; }
    if (now > this.until) { this.phase = 'reveal'; this.toldAt = now; return 'late'; }
    return null;
  }

  // Where a light is, from -1, its slowest, to 1, its fastest. Each heart is drawn against its own size, so a bigger wave is no clue
  height(i, t) { const h = this.hearts[i]; return h.usual === undefined || !h.line.length ? 0 : soften((softPace(h.line, t) - h.usual) / h.size, 1, .7); }

  // The guide: 1 with full lungs. After the answer it goes on until the round goes away
  air(now) { return guideAt(now, this.from) * (this.phase === 'reveal' ? smooth((REVEAL - (now - this.toldAt)) / 1.6) : 1); }

  // How your heart followed your breath in this round, and how the stranger's did. The first 1.5 seconds belong to the breath before.
  // breath: {at, own}. at(t): from 0 to 1. own: it is your own breath, seen by the camera, and not only the guide
  look(breath = { at: t => guideAt(t, this.from), own: false }) {
    const from = this.from + 1.5, to = this.end - .4, [fit, other] = this.hearts.map(h => follows(h.line, breath.at, from, to, breath.own ? 0 : EARLY));
    let breaths = 0, count = 0;
    for (let start = from; start + BREATH <= to + .01; start += BREATH) {
      const times = Array.from({ length: 4 * BREATH }, (_, i) => start + i / 4);
      breaths++;
      if (likeness(times.map(t => softPace(this.hearts[0].line, t)), times.map(t => breath.at(t - fit.late))) >= .5) count++;
    }
    return { seconds: this.at - this.since, side: this.side, level: this.level, own: breath.own, measured: to - from, ...fit, breaths, count, strangerLike: other.like };
  }
  // side: -1 for the left light, 1 for the right one. Returns the round, or null when it is too soon
  answer(side, now, breath) {
    if (!this.ready(now)) return null;
    const round = { ...this.look(breath), pick: side, right: side === this.side };
    // Two right answers in a row bring a closer stranger, and a wrong one brings an easier one
    const before = this.rounds.at(-1), again = before?.right && before.level === this.level;
    this.rounds.push(round);
    this.level = round.right ? Math.min(LEVELS.length - 1, this.level + (again ? 1 : 0)) : Math.max(0, this.level - 1);
    this.phase = 'reveal'; this.toldAt = now;
    return round;
  }

  // Both lights flash with their beats, each one a moment after it happened
  flashes(now) { return this.hearts.map(h => { const last = h.beats.findLast(t => t + this.late <= now); return last === undefined ? 0 : flash(now - this.late - last); }); }
  // What the scene draws. null without a round. lines: how much of the lines behind both lights is shown
  lights(now) {
    if (!this.on) return null;
    const [mine, other] = this.flashes(now), told = this.phase === 'reveal' ? now - this.toldAt : -1, shown = told < 0 ? 1 : 1 - smooth(told / 1.6), apart = smooth((now - this.partedAt) / 1.6);
    const lines = this.waiting ? 1 - smooth((now - this.waitingAt) / .8) : smooth((now - this.since) / 1.6);
    return { mine, other: other * shown, side: this.side, shown, lines, apart: told > REVEAL - 1.6 ? smooth((REVEAL - told) / 1.6) : apart, up: this.height(0, now) * lines, otherUp: this.height(1, now) * lines };
  }
  // The beats that should sound now: [{side, height}]. Call once per frame
  sounds(now) {
    const from = this.heardAt ?? now; this.heardAt = now;
    return this.hearts.flatMap((h, i) => h.beats.filter(t => t + this.late > from && t + this.late <= now && now - from < .5).map(t => ({ side: i ? -this.side : this.side, height: this.height(i, t), mine: !i })));
  }
}

// whose: "Your", "Their" in a ride of someone else, "The" for a simulated heart
const own = { Your: ['your heart', 'your'], Their: ['their heart', 'their'], The: ['the simulated heart', 'the'] };
const LINE = {
  live: 'The blue line is your breath, live. The walls move with it.',
  saved: its => `The blue line is ${its} breath. The walls move with it.`,
  guide: 'The blue line shows how to breathe. The walls move with it.',
};
// What to look at, and then what to answer. t: seconds since the first breath in began. ready: an answer counts now
// breath: where the blue line comes from. live: your chest right now, saved: the chest in a saved ride, guide: the camera does not see it
export function askBreath(t, whose = 'Your', breath = 'guide', ready = false) {
  const [heart, its] = own[whose];
  const line = ready ? 'Choose the gold line that rises and falls with the blue one: ← or →' : t >= READY ? 'Keep breathing. One more breath will make it clearer.' : !breathingIn(Math.max(0, t), 0) ? `Breathing in speeds ${heart} up, so its gold line goes up with the blue one.` : breath === 'saved' ? LINE.saved(its) : whose === 'The' ? 'The blue line is a simulated breath. The walls move with it.' : LINE[breath];
  return [`Two hearts. Which gold line follows ${its} breath?`, line];
}
// While there is no clear pulse. lost: there was one before. trouble: what the camera needs, in words, or nothing
export function waitWords(lost, trouble, whose = 'Your', breath = 'guide') {
  const title = whose === 'The' ? 'The simulated heart stopped.' : !lost ? 'Breathe slowly, with these words.' : breath === 'live' ? 'I lost your pulse, but I still see your breath.' : `I lost ${own[whose][1]} pulse.`;
  return [title, trouble || (whose === 'The' ? 'Press 1 to start it again.' : lost ? 'Keep breathing, and hold still. It takes about 25 seconds to find it again.' : 'I am looking for a clear pulse. Hold still.')];
}
// A heart that ignores the breath can look like it by chance, and the less was measured, the easier. So a short round must fit better
const clearWave = ({ like, low, high, measured, own }) => high - low >= 3 && like >= (measured < 1.9 * BREATH ? .85 : measured < 2.9 * BREATH ? .7 : .6) + (own ? 0 : .05);
export function breathWords(round, whose = 'Your') {
  const [heart, its] = own[whose], { right, low, high, breaths, count } = round;
  const title = right === undefined ? `This one is ${heart}.` : right ? `Yes. That is ${heart}.` : `No, that was a stranger. This one is ${heart}.`;
  if (!clearWave(round)) return [title, `It did not clearly follow ${its} breath this time. That is common. Slower breaths help.`];
  const sped = `sped up, from about ${Math.round(low)} to ${Math.round(high)} beats per minute.`;
  return [title, breaths < 2 ? `With ${its} breath in it ${sped}` : count === breaths ? `With each breath in it ${sped}` : `In ${count} of ${breaths} breaths it ${sped}`];
}
// For the end of the ride
export function breathsWords(rounds, whose = 'Your') {
  const best = rounds.filter(clearWave).sort((a, b) => (b.high - b.low) - (a.high - a.low))[0];
  return best ? `Breathing in took ${own[whose][0]} from about ${Math.round(best.low)} to ${Math.round(best.high)} beats per minute. ` : '';
}
