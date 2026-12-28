// Chooses how fine the picture is, from the pictures that really get drawn per second.
// The time between two pictures says little: a busy card draws them in bursts.
const SLOW = 28; // milliseconds per picture, about 36 per second
const FULL = 18; // about 55 per second

export class Pace {
  constructor(levels) { this.levels = levels; this.level = 0; this.step = 0; this.triedAgain = false; this.rest(0); }
  rest(now, wait = 1000) { this.from = now + wait; this.drawn = this.slow = this.fast = 0; } // the first pictures are slow on any card

  // Call on every picture. True when the level changed.
  frame(now, hidden = false) {
    if (hidden || !this.from) { this.rest(now); return false; }
    if (now < this.from) return false;
    this.drawn++;
    const time = now - this.from;
    if (time < 1000) return false;
    const each = time / this.drawn;
    this.from = now; this.drawn = 0;
    this.slow = each > SLOW ? this.slow + 1 : 0;
    this.fast = each < FULL ? this.fast + 1 : 0;
    if (this.slow >= 2 && this.level < this.levels - 1) this.level += this.step = Math.min(this.levels - 1 - this.level, each > 2 * SLOW ? 2 : 1); // one slow second can be anything
    else if (this.fast >= 4 && this.level > 0 && !this.triedAgain) { this.triedAgain = true; this.level -= this.step; } // maybe only the start was slow
    else return false;
    this.rest(now, 500);
    return true;
  }
}
