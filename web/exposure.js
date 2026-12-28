// A webcam on automatic looks at the whole picture. With a dark room behind you it lets in too much light, your face turns
// white, and white has no color to read. SmartSpectra takes care of this in the app. Here, where the browser can (Chrome and
// Edge, with most webcams), the page sets the exposure by the face, and gives it back at the end.
// In weak light automatic stays: it takes only 7 or 8 pictures per second, but bright ones, and the reader works with that.
// Part of the face that is burned (white). The reader still works with half of it burned, and not with 60%
export const TOO_HOT = .4;
const HOT = .2, COOL = .08;       // it acts above the first one, and then it goes on until the second one
const DIM = 80, GOOD = 125, BRIGHT = 185; // brightness of the face, from 0 to 255
const LONGEST = 330;  // in units of 0.0001 s: longer than this and the camera cannot take 30 pictures per second
const SETTLE = .7;    // seconds for a change to arrive in the picture
const TRIES = 9;

export class Exposure {
  constructor(track) { this.track = track; this.time = null; this.changedAt = -Infinity; this.badSince = null; this.tries = 0; this.quit = false; }

  range() {
    let can = {};
    try { can = this.track.getCapabilities?.() ?? {}; } catch { /* some browsers do not have it */ }
    const time = can.exposureTime;
    return can.exposureMode?.includes('manual') && can.exposureMode.includes('continuous') && time?.max > time?.min ? { least: Math.max(1, time.min), most: Math.min(LONGEST, time.max) } : null;
  }
  async set(values) {
    try { await this.track.applyConstraints({ advanced: [values] }); return true; } catch { this.quit = true; return false; }
  }

  // Call it a few times per second while there is no pulse: a change in the middle of a good reading would break it.
  // True while the camera is being adjusted
  tend(t, { light, burned }) {
    if (this.quit || light === null) return false;
    if (t - this.changedAt < SETTLE) return true;
    const busy = this.tries > 0, hot = burned > (busy ? COOL : HOT) || light > BRIGHT, dark = this.time !== null && light < (busy ? DIM : 45); // too dark only after its own changes, or when the lamp goes off
    if (!hot && !dark) { this.badSince = null; this.tries = 0; return false; }
    this.badSince ??= t;
    if (!busy && t - this.badSince < 1) return false; // automatic exposure gets one second to solve it alone
    const range = this.range();
    if (!range) return false;
    // It only knows its own number once it is manual, so the first one is a guess
    const next = this.time === null ? 150 : this.time * (burned > TOO_HOT ? .5 : burned > COOL ? .7 : Math.min(2, Math.max(.5, GOOD / light)));
    const time = Math.round(Math.min(range.most, Math.max(range.least, next)));
    if (time === this.time || ++this.tries > TRIES) {
      if (dark) this.give(); // not even the longest one is enough: automatic sees more
      this.quit = true;
      return false;
    }
    this.time = time; this.changedAt = t;
    this.set({ exposureMode: 'manual', exposureTime: time });
    return true;
  }
  // The camera would keep our number for the next program that opens it
  async give() {
    if (this.time === null) return;
    this.time = null;
    await this.set({ exposureMode: 'continuous' });
  }
}
