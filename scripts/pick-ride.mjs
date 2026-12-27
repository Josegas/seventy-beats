// Turns one saved session into web/real-ride.js, the ride that the web page shows to everyone.
// Only what the replay needs: no date, no notes, no score. Times start at zero.
// Use: node scripts/pick-ride.mjs sessions/<file>.json [seconds to keep]
import fs from 'node:fs';

const [file, keep = '108'] = process.argv.slice(2);
const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
const from = saved.packets.find(p => p.rate.length).now - 3, to = from + Number(keep);
const time = t => +(t - from).toFixed(3), inside = t => t >= from && t <= to;
const sample = ([t, v, confidence, stable]) => [time(t), +v.toFixed(3), Math.round(confidence), stable];
const ride = {
  packets: saved.packets.filter(p => inside(p.now)).map(p => ({ now: time(p.now), rate: p.rate.map(sample), wave: p.wave.map(sample) })),
  checks: [[0, saved.checks.findLast(([t]) => t <= from)?.[1] ?? 0], ...saved.checks.filter(([t]) => inside(t)).map(([t, code]) => [time(t), code])],
  fps: saved.fps.filter(([t]) => inside(t)).map(([t, v]) => [time(t), +v.toFixed(1)]),
};
fs.writeFileSync(new URL('../web/real-ride.js', import.meta.url), `// One real ride, only numbers. Made by scripts/pick-ride.mjs\nexport default ${JSON.stringify(ride)};\n`);
console.log(`${ride.packets.length} packets, ${keep} seconds`);
