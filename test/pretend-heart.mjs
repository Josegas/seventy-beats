// A pretend heart for tests only. It makes a pulse wave from known beats and delivers it like the SDK did in two
// public recordings: nothing for a while, then 10.5 s of old wave at once, then a few late samples every 0.2 s.
import { BeatClock } from '../src/renderer/beat-clock.js';

function random(seed) {
  return () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
const bump = (x, center, width) => Math.exp(-(((x - center) / width) ** 2));

export const FIRST_PULSE = 12;

// gaps: seconds between real heartbeats. Without them, rate(t) gives beats per minute at that moment.
// trustAfter: seconds until SmartSpectra trusts its readings. gone(t): true while the camera has no signal.
// noRate(t): true while the wave comes without a pulse rate.
// Returns the true beats, and the packets with their arrival time, like a saved session.
export function pretendPackets({ seconds = 60, gaps, rate = () => 70, late = 1.4, noise = .13, confidence = 95, seed = 1, trustAfter = 4, gone = () => false, noRate = () => false } = {}) {
  const r = random(seed), normal = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const beats = [];
  // Real hearts are not metronomes: breathing moves each gap about 3%, and chance about 2%
  const gap = t => 60 / rate(t) * (1 + .03 * Math.sin(2 * Math.PI * t / 4.2) + .02 * normal());
  for (let t = .4, i = 0; t < seconds + 2; t += gaps ? gaps[i++ % gaps.length] : gap(t)) beats.push(t);
  const measured = t => { // the SDK averages the last seconds
    const recent = beats.filter(b => b <= t && b > t - 10);
    return 60 * (recent.length - 1) / (recent.at(-1) - recent[0]) + .8 * normal();
  };
  const wave = [];
  for (let t = 0, i = 0, shake = 0; t < seconds; t += .032) {
    while (i < beats.length - 1 && beats[i + 1] < t - .6) i++;
    shake = .6 * shake + .8 * normal(); // camera noise drifts, it is not a new number every sample
    let v = noise * shake;
    for (let k = i; k < beats.length && beats[k] < t + .6; k++) v += bump(t, beats[k], .09) + .35 * bump(t, beats[k] + .28, .1);
    wave.push({ t, v, confidence, stable: true });
  }
  const packets = [];
  let sent = wave.findIndex(p => p.t >= FIRST_PULSE - late - 10.5), nextRate = FIRST_PULSE;
  for (let now = FIRST_PULSE; now < seconds; now += .2) {
    const packet = { now, rate: [], wave: [] };
    for (; sent < wave.length && wave[sent].t <= now - late; sent++) if (!gone(wave[sent].t)) packet.wave.push(wave[sent]);
    if (now >= nextRate && !gone(now - late) && !noRate(now)) {
      nextRate = now + .8;
      packet.rate.push({ t: now - late, v: measured(now - late), confidence: now < FIRST_PULSE + trustAfter ? Math.min(48, confidence) : confidence, stable: true });
    }
    if (packet.wave.length || packet.rate.length) packets.push(packet);
  }
  return { beats, packets };
}

// Runs only the beat clock, 72 frames per second.
export function ride({ seconds = 60, lead = 0, ...options } = {}) {
  const { beats, packets } = pretendPackets({ seconds, ...options }), clock = new BeatClock({ lead }), pushes = [];
  let heardAt = -Infinity, proven = false;
  for (let now = 0; now < seconds; now += 1 / 72) {
    while (packets.length && packets[0].now <= now) {
      const p = packets.shift();
      for (const m of p.rate) clock.addRate({ t: m.t, bpm: m.v, confidence: m.confidence });
      if (p.wave.length) { heardAt = now; clock.addWave(p.wave, now); }
    }
    if (now - heardAt > 3) clock.drop();
    proven ||= clock.proven;
    if (clock.tick(now)) pushes.push({ t: now, locked: clock.locked });
  }
  // What should be felt on the beat is the push plus the lead
  const off = pushes.filter(p => p.locked).map(p => Math.min(...beats.map(b => Math.abs(b - p.t - lead)))).sort((a, b) => a - b);
  return { clock, beats, pushes, proven, locked: off.length, onTime: off.filter(x => x <= .15).length / (off.length || 1), typicalMs: 1000 * (off[off.length >> 1] ?? NaN) };
}
