// Plays a saved session again, each packet as late as it really arrived. The camera stays off.
const sample = (base, [t, v, confidence, stable]) => ({ t: base + t, v, confidence, stable: !!stable });

export class Replay {
  constructor(saved, now) {
    this.events = [
      ...saved.packets.map(p => ({ at: p.now, make: base => ({ type: 'pulse', now: base + p.now, rate: p.rate.map(m => sample(base, m)), wave: p.wave.map(m => sample(base, m)), chest: (p.chest ?? []).map(m => sample(base, m)) }) })),
      ...saved.checks.map(([at, code]) => ({ at, make: () => ({ type: 'validation', code }) })),
      ...saved.fps.map(([at, fps]) => ({ at, make: () => ({ type: 'camera', fps }) })),
      ...(saved.light ?? []).map(([at, light]) => ({ at, make: () => ({ type: 'camera', light }) })),
    ].sort((a, b) => a.at - b.at);
    // Skip the long wait before the first pulse, but keep its last 3 seconds
    const firstPulse = saved.packets.find(p => p.rate.length)?.now ?? 0;
    this.base = now - Math.max(0, firstPulse - 3);
    this.end = this.base + (this.events.at(-1)?.at ?? 0);
    // When that person breathed with the guide: the round in the lungs, its first breath, and its end
    this.breaths = (saved.breaths ?? []).filter(b => b[2] > 12 && b[3] > -2).map(([since, from, seconds]) => ({ since: this.base + since, from: this.base + from, until: this.base + since + seconds }));
  }
  due(now) {
    const messages = [];
    while (this.events.length && this.base + this.events[0].at <= now) messages.push(this.events.shift().make(this.base));
    return messages;
  }
  done(now) { return now > this.end + 1; }
}
