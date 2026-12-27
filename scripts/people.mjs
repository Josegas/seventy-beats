// The app against a sensor on the finger, with recorded videos of 18 people. No camera, no key, no credits:
//   npm run people
// SmartSpectra read the videos once (see scripts/read-clip.mjs). This plays its numbers through today's app, as late as
// they came, and compares each push with the finger.
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
import { Ride } from '../src/renderer/ride.js';
import { compare } from './results.mjs';

const START = 1_790_000_000;
export const read = () => JSON.parse(fs.readFileSync(new URL('../test/people.json', import.meta.url), 'utf8')).people;

export function ridePerson({ seconds, packets, checks, finger }, options) {
  const ride = new Ride(options), lead = ride.lead, pushes = [];
  ride.clear(START);
  const shift = ([t, v, confidence, stable]) => ({ t: START + t, v, confidence, stable: !!stable });
  const events = [
    ...packets.map(p => [p.now, { type: 'pulse', now: START + p.now, rate: p.rate.map(shift), wave: p.wave.map(shift) }]),
    ...checks.map(([t, code]) => [t, { type: 'validation', code }]),
  ].sort((a, b) => a[0] - b[0]);
  for (let t = 0; t < seconds; t += 1 / 72) {
    while (events.length && events[0][0] <= t) ride.take(events.shift()[1], START + t);
    if (ride.tick(START + t)) pushes.push({ t: t + lead, clear: ride.clock.fired.at(-1).locked }); // when it should be felt
  }
  const all = pushes.map(p => p.t), clear = pushes.filter(p => p.clear).map(p => p.t);
  const result = { pushes: all.length, finger: finger.filter(b => b >= all[0] - .2 && b <= all.at(-1) + .4).length, clear: 0, onTime: 0, metronome: 0 };
  if (clear.length < 10) return result;
  // The fair rival: a metronome that already knows this person's average pace. The finger's own delay is taken away for both.
  const during = finger.filter(b => b >= clear[0] && b <= clear.at(-1)), pace = (during.at(-1) - during[0]) / (during.length - 1);
  return { ...result, clear: clear.length, onTime: compare(clear, finger).onTime, metronome: compare(clear.map((_, i) => clear[0] + i * pace), finger).onTime };
}

export function total(results) {
  const sum = key => results.reduce((s, r) => s + r[key], 0), apart = results.map(r => Math.abs(r.pushes - r.finger));
  return { people: results.length, same: apart.filter(d => d === 0).length, within1: apart.filter(d => d <= 1).length, clear: sum('clear'), onTime: sum('onTime'), metronome: sum('metronome') };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const people = read(), results = people.map(p => ridePerson(p)), percent = (a, b) => b ? `${Math.round(100 * a / b)}%` : '–';
  console.log('person   age  state          pushes  finger   on time  metronome');
  people.forEach((p, i) => {
    const r = results[i];
    console.log(`${p.id}  ${String(p.age).padStart(5)}  ${p.state.padEnd(12)}  ${String(r.pushes).padStart(6)}  ${String(r.finger).padStart(6)}   ${percent(r.onTime, r.clear).padStart(7)}  ${percent(r.metronome, r.clear).padStart(9)}`);
  });
  const t = total(results);
  console.log(`\nSame number of heartbeats as the finger: ${t.same} of ${t.people} people. One apart or less: ${t.within1} of ${t.people}.`);
  console.log(`On a clear pulse, ${t.onTime} of ${t.clear} pushes (${percent(t.onTime, t.clear)}) landed within 150 ms of the finger. A metronome at each person's own pace: ${percent(t.metronome, t.clear)}.`);
}
