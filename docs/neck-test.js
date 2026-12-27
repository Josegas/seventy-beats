// The neck test: two fingers on the neck, picture and sound off, three rounds of 30 seconds.
// It runs by itself, because reaching for the keyboard moves the body and the camera loses the pulse.
export const ROUNDS = 3, ROUND = 30, READY = 6;

export class NeckTest {
  constructor() { this.phase = 'waiting'; this.round = 1; this.until = 0; this.counted = false; }

  // Call every frame. riding: true while heartbeats are pushing. Returns what to note in the saved session.
  tick(now, riding) {
    if (this.phase === 'done') return [];
    // Without a pulse there is nothing to compare with. The picture comes back and the round starts over.
    if (!riding) { const notes = this.dark ? ['see'] : []; this.phase = 'waiting'; this.counted = false; return notes; }
    if (this.phase === 'waiting') { this.enter('ready', now + READY); return ['blind']; }
    if (now < this.until) return [];
    if (this.phase === 'ready') { this.enter('counting', now + ROUND); return ['round']; }
    if (this.round === ROUNDS) { this.phase = 'done'; return ['end', 'see']; }
    this.round++;
    this.counted = true; // there is a number to remember
    this.enter('ready', now + READY);
    return ['end'];
  }
  enter(phase, until) { this.phase = phase; this.until = until; }

  // Picture and sound are off
  get dark() { return this.phase === 'ready' || this.phase === 'counting'; }
  // From 1 down to 0 while counting
  left(now) { return this.phase === 'counting' ? Math.max(0, this.until - now) / ROUND : 0; }

  // The words on the dark screen: a title and a line
  words() {
    const round = `Round ${this.round} of ${ROUNDS}`;
    if (this.phase === 'counting') return ['Count the beats', round];
    if (this.counted) return ['Stop. Remember your number.', `${round} is next.`];
    return ['Get ready', this.round === 1 ? 'When the bar appears, count the beats on your neck until it runs out.' : `${round} starts over.`];
  }
}
