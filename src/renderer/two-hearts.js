// Two hearts: a stranger's heart joins the ride. Two lights beat in front of you, and only one of them is you.
// While you choose, only your heart may tell you, by its sound or in your fingers: no pushes and no numbers.
import { STRANGERS } from './strangers.js';

// How much faster or slower than you the stranger beats. A right answer brings the next one closer to you.
export const LEVELS = [.2, .16, .13, .1, .08, .06];
const LISTEN = 3;     // your beats before an answer counts
const LONGEST = 26;   // your beats before the round closes without an answer
const PATIENCE = 1.5; // seconds with an unclear pulse before the round is cancelled
export const REVEAL = 4.5; // seconds
const FIRST = 12, REST = 5; // pushes before the first round, and between rounds
export const ROUNDS = 3; // in a normal ride. The G key plays without an end

const mean = a => a.reduce((x, y) => x + y, 0) / a.length;
const gaps = times => times.slice(1).map((t, i) => t - times[i]);
const smooth = x => { const k = Math.min(1, Math.max(0, x)); return k * k * (3 - 2 * k); };
// One beat of light: up in 0.04 s, then it fades. The same for both hearts.
const flash = since => since < 0 ? 0 : Math.min(1, since / .04) * Math.exp(-Math.max(0, since - .04) / .15);

export class TwoHearts {
  constructor(random = Math.random) { this.random = random; this.clear(); }
  clear() { this.phase = 'off'; this.rounds = []; this.level = 0; this.rest = FIRST; }

  get choosing() { return this.phase === 'choosing'; }

  // Your heart pushed. now: seconds. period: seconds between your beats. clear: the camera reads you well enough to be fair.
  // Returns 'open' when a round starts.
  push(now, period, clear) {
    if (this.choosing) { this.mine.push(now); return null; }
    if (this.phase === 'reveal') { this.mine.push(now); return null; }
    if (--this.rest > 0 || !clear) return null;
    this.open(now, period);
    return 'open';
  }

  open(now, period) {
    const names = Object.keys(STRANGERS), beats = STRANGERS[names[Math.floor(this.random() * names.length)]];
    const from = Math.floor(this.random() * (beats.length - LONGEST)), part = beats.slice(from, from + LONGEST);
    const pace = period / (1 + (this.random() < .5 ? -1 : 1) * LEVELS[this.level]);
    this.phase = 'choosing'; this.since = now; this.unclear = null;
    this.side = this.random() < .5 ? -1 : 1;            // where your light goes: -1 left, 1 right
    this.steps = part.map(ms => ms * pace / mean(part)); // the stranger's own rhythm, at the pace of this level
    this.next = now + this.random() * pace;
    this.mine = [now]; this.other = [];
  }

  // Call every frame. Returns 'cancelled' or 'late' when the round closes by itself, and 'done' after the answer was shown.
  tick(now, clear) {
    if (this.phase === 'off') return null;
    while (now >= this.next) { this.other.push(this.next); this.next += this.steps[(this.other.length - 1) % this.steps.length]; }
    if (this.phase === 'reveal') {
      if (now - this.since < REVEAL) return null;
      this.phase = 'off'; this.rest = REST;
      return 'done';
    }
    if (clear) this.unclear = null;
    else if (now - (this.unclear ??= now) > PATIENCE) { this.phase = 'off'; this.rest = REST; return 'cancelled'; }
    if (this.mine.length > LONGEST) { this.phase = 'off'; this.rest = REST; return 'late'; }
    return null;
  }

  // side: -1 for the left light, 1 for the right one. Returns the round, or null when it is too soon.
  answer(side, now) {
    if (!this.choosing || this.mine.length <= LISTEN || this.other.length < LISTEN) return null;
    const round = {
      seconds: now - this.since, asked: LEVELS[this.level], side: this.side, pick: side, right: side === this.side,
      // what it really was, not what was planned: hearts change pace while you choose
      difference: mean(gaps(this.mine)) / mean(gaps(this.other)) - 1,
    };
    this.rounds.push(round);
    this.level = Math.min(LEVELS.length - 1, Math.max(0, this.level + (round.right ? 1 : -1)));
    this.phase = 'reveal'; this.since = now;
    return round;
  }

  // What to draw: how bright each light is, how far apart they are, and on which side yours is. null without a round.
  lights(now) {
    if (this.phase === 'off') return null;
    const shown = this.phase === 'reveal' ? 1 - smooth((now - this.since) / 1.6) : 1;
    return {
      mine: flash(now - this.mine.at(-1)), other: flash(now - (this.other.at(-1) ?? Infinity)) * shown,
      side: this.side, apart: this.phase === 'reveal' ? 1 - smooth((now - this.since - .5) / 1.4) : smooth((now - this.since) / 1.2), shown,
    };
  }

  // closest: a few beats are not enough to say that two hearts were 1% apart, so it never claims less than the round asked for
  score() {
    const right = this.rounds.filter(r => r.right);
    return { right: right.length, of: this.rounds.length, closest: right.length ? Math.min(...right.map(r => Math.max(r.asked, Math.abs(r.difference)))) : null };
  }
}

const percent = x => `${Math.max(1, Math.round(100 * Math.abs(x)))}%`;
// heard: the heart belongs to someone else. byEar: it is yours, and you hear it. Without both, you can only feel it
export const askWords = (heard, byEar = false) => heard
  ? ['Two hearts. Only one of them is the heart you hear.', 'Listen, then press ← or →']
  : ['Two hearts. Only one of them is yours.', byEar ? 'The sound is your heart. Press ← or →' : 'Feel your pulse, then press ← or →'];
export function answerWords({ right, difference }, heard = false) {
  const pace = `The stranger beats ${percent(difference)} ${difference > 0 ? 'faster' : 'slower'}.`;
  return [right ? heard ? 'Yes, that is the heart you hear.' : 'Yes. That is your heart.' : heard ? 'No, that was the stranger.' : 'No, that was a stranger. This one is you.', pace];
}
export function heartsWords({ right, of, closest }, heard = false, byFeel = false) {
  if (!of) return '';
  const luck = of / 2, best = closest === null ? '' : ` The closest stranger you told apart was ${percent(closest)} away.`;
  return `You found ${heard ? 'the real' : 'your own'} heart ${right} of ${of} time${of === 1 ? '' : 's'}${byFeel ? ', only by feeling it' : ''}. Luck alone gives ${Number.isInteger(luck) ? luck : luck.toFixed(1)}.${best} `;
}
