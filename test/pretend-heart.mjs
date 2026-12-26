// A pretend heart for tests only. It makes a pulse wave from known beats and delivers it late, like the SDK does.
import { BeatClock } from '../src/renderer/beat-clock.js';

function random(seed) {
  return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const bump = (x, center, width) => Math.exp(-(((x - center) / width) ** 2));

// rate(t): beats per minute at that moment. gone(t): true while the camera has no signal.
export function ride({ seconds = 60, rate = () => 70, late = 1.4, noise = .05, confidence = 95, seed = 1, gone = () => false, lead = 0 } = {}) {
  const r = random(seed), normal = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const beats = [];
  // Real hearts are not metronomes: breathing moves each gap about 3%, and chance about 2%
  for (let t = .4; t < seconds + 2; t += 60 / rate(t) * (1 + .03 * Math.sin(2 * Math.PI * t / 4.2) + .02 * normal())) beats.push(t);
  const wave = [];
  for (let t = 0, i = 0; t < seconds; t += 1 / 30) {
    while (i < beats.length - 1 && beats[i + 1] < t - .6) i++;
    let v = noise * normal();
    for (let k = i; k < beats.length && beats[k] < t + .6; k++) v += bump(t, beats[k], .09) + .35 * bump(t, beats[k] + .28, .1);
    wave.push({ t, v });
  }
  const clock = new BeatClock({ lead }), pushes = [];
  let sent = 0, nextPacket = 0, nextRate = 8, heardAt = -Infinity, firstLock = null;
  for (let now = 0; now < seconds; now += 1 / 72) {
    if (now >= nextPacket) {
      nextPacket += .25;
      const packet = [];
      for (; sent < wave.length && wave[sent].t <= now - late; sent++) if (!gone(wave[sent].t)) packet.push(wave[sent]);
      if (now >= nextRate && !gone(now - late)) { nextRate = now + 1; clock.addRate({ t: now - late, bpm: rate(now - late) + normal(), confidence }); }
      if (packet.length) { heardAt = now; clock.addWave(packet, now); }
    }
    if (now - heardAt > 3) clock.drop();
    if (clock.locked) firstLock ??= now;
    if (clock.tick(now)) pushes.push({ t: now, locked: clock.locked });
  }
  const off = pushes.filter(p => p.locked).map(p => Math.min(...beats.map(b => Math.abs(b - p.t)))).sort((a, b) => a - b);
  return { clock, beats, pushes, firstLock, locked: off.length, onTime: off.filter(x => x <= .15).length / (off.length || 1), typicalMs: 1000 * (off[off.length >> 1] ?? NaN) };
}
