// One lap around the body in 70 heartbeats. At rest each beat moves about 70 ml and a body holds about 5 liters,
// so about 70 beats move as much blood as you have. The order of the places is real. Their lengths and sizes are not.
export const BEATS = 70;
export const STEP = 26; // how far one heartbeat takes you, in scene units: always the same

export const PLACES = [
  { from: 0, name: 'Heart', line: 'Your heart sends you out.' },
  { from: 3, name: 'Artery', line: 'Bright red blood, full of oxygen.' },
  { from: 24, name: 'Capillary', line: 'So narrow that red cells pass almost one by one. They give away oxygen here.' },
  { from: 37, name: 'Vein', line: 'The way back. With less oxygen the blood is darker, but never blue.' },
  { from: 50, name: 'Heart', line: 'Through the right side of your heart, on to the lungs.' },
  { from: 54, name: 'Lungs', line: 'Air is a very thin wall away. The cells load oxygen and turn bright again.' },
  { from: 66, name: 'Heart', line: 'Almost home.' },
];
// beat: heartbeats since the lap began, from 0 to 70
export const placeAt = beat => PLACES.findLast(p => p.from <= beat % BEATS);

const smooth = (a, b, x) => { const k = Math.min(1, Math.max(0, (x - a) / (b - a))); return k * k * (3 - 2 * k); };
const band = (b, from, to, soft = 1.2) => smooth(from - soft, from + soft, b) * (1 - smooth(to - soft, to + soft, b));
// What the scene looks like at each point of the lap
export function lookAt(beat) {
  const b = (beat % BEATS + BEATS) % BEATS;
  const heart = 1 - band(b, 2.5, 67) + band(b, 50.5, 53.5), capillary = band(b, 25, 36), lungs = band(b, 55, 65), vein = band(b, 38, 49.5);
  return {
    width: 1 - .2 * smooth(4, 22, b) * (1 - smooth(36, 40, b)) + .5 * heart - .36 * capillary + .2 * vein - .3 * lungs,
    oxygen: 1 - smooth(26.5, 35.5, b) + smooth(56.5, 63.5, b),
    capillary, lungs,
  };
}

const mean = list => list.reduce((x, y) => x + y, 0) / list.length;
// Counts the pushes and times each lap
export class Lap {
  constructor() { this.clear(); }
  clear() { this.pushes = 0; this.last = -Infinity; this.gaps = []; this.times = []; this.doneAt = -Infinity; this.cut = false; }
  // t: seconds. True when this push completes a lap.
  push(t) {
    if (this.beat === BEATS) this.gaps = [];
    if (t - this.last < 2) this.gaps.push(t - this.last); // a longer gap is a pause, not a heartbeat
    this.last = t;
    this.pushes++;
    if (this.beat !== BEATS) return false;
    if (this.cut) { this.cut = false; return false; } // a part of this lap was skipped, so it does not count
    this.times.push(this.gaps.length ? BEATS * mean(this.gaps) : null);
    this.doneAt = t;
    return true;
  }
  jump(beat) { this.pushes = this.pushes - this.beat + beat; this.cut = true; }
  // From 1 to 70. 0 before the first push
  get beat() { return this.pushes ? (this.pushes - 1) % BEATS + 1 : 0; }
}
export const lapWords = seconds => `Once around the body: 70 heartbeats${seconds ? `, ${Math.round(seconds)} seconds` : ''}.`;
export function lapsWords(times) {
  const n = times.length, last = times.at(-1);
  if (!n) return '';
  return `You went around the body ${n === 1 ? 'once' : `${n} times`}${last ? `, ${n === 1 ? '' : 'the last one '}in ${Math.round(last)} seconds` : ''}. `;
}
