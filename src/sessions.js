// Saves each camera session as numbers only, on this computer. No images, no name, nothing about the person.
const fs = require('node:fs');
const path = require('node:path');

const FOLDER = path.join(__dirname, '..', 'sessions'); // ignored by Git
// Notes for the tests with a person: a beat they feel, a moment, the picture and sound off or on, and a round of counting.
const NOTES = ['tap', 'mark', 'blind', 'see', 'round', 'end'];

class Recording {
  constructor(now) { this.start = now; this.packets = []; this.checks = []; this.fps = []; this.pushes = []; this.notes = []; this.rounds = []; this.glow = null; this.score = null; }
  at(t) { return Number((t - this.start).toFixed(4)); } // seconds since the camera was asked to start
  sample(m) { return [this.at(m.t), Number(m.v.toPrecision(6)), Math.round(m.confidence), m.stable ? 1 : 0]; }

  // Arrival time is kept with each packet, so a replay can be as late as the real wave was.
  addPulse(now, rate, wave) { this.packets.push({ now: this.at(now), rate: rate.map(m => this.sample(m)), wave: wave.map(m => this.sample(m)) }); }
  addCheck(now, code) { this.checks.push([this.at(now), code]); }
  addFps(now, fps) { this.fps.push([this.at(now), Number(fps.toFixed(1))]); }

  addPush(t, locked) { this.pushes.push([this.at(t), locked ? 1 : 0]); }
  // One round of the two hearts: when, how long it took, if the answer was right, how far the stranger's pace was, and if the person heard their heart
  addRound(t, seconds, right, difference, byEar) { this.rounds.push([this.at(t), Number(seconds.toFixed(1)), right ? 1 : 0, Number(difference.toFixed(3)), byEar ? 1 : 0]); }
  addNote(t, kind) { this.notes.push([this.at(t), kind]); }

  toJSON() {
    return {
      format: 1,
      started: new Date(this.start * 1000).toISOString(),
      columns: { rate: ['t', 'beatsPerMinute', 'confidence', 'stable'], wave: ['t', 'value', 'confidence', 'stable'], checks: ['t', 'validationCode'], fps: ['t', 'framesPerSecond'], pushes: ['t', 'onClearPulse'], notes: ['t', 'kind'], rounds: ['t', 'seconds', 'right', 'strangerFasterBy', 'byEar'], glow: ['shown', 'strength', 'chance', 'parts', 'percent', 'secondsLate'] },
      score: this.score,
      packets: this.packets,
      checks: this.checks,
      fps: this.fps,
      pushes: this.pushes,
      notes: this.notes,
      rounds: this.rounds,
      glow: this.glow,
    };
  }

  // Returns the file path, or null when the camera gave nothing worth keeping.
  save(folder = FOLDER) {
    if (!this.packets.length && !this.checks.length) return null;
    fs.mkdirSync(folder, { recursive: true, mode: 0o700 });
    const local = new Date(this.start * 1000).toLocaleString('sv-SE').replace(' ', '_').replaceAll(':', '-'); // 2026-12-26_01-43-57
    const file = path.join(folder, `${local}.json`);
    fs.writeFileSync(file, JSON.stringify(this), { mode: 0o600 }); // only this user can read it
    return file;
  }
}

// The newest saved session that has a pulse, or null.
function lastSession(folder = FOLDER) {
  let files = [];
  try { files = fs.readdirSync(folder).filter(name => name.endsWith('.json')).sort().reverse(); } catch { /* nothing saved yet */ }
  for (const name of files) {
    try {
      const saved = JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8'));
      if (saved.format === 1 && saved.packets.some(p => p.rate.length)) return saved;
    } catch { /* not a session: try the one before */ }
  }
  return null;
}

module.exports = { Recording, lastSession, NOTES };
