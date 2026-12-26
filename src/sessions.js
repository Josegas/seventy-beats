// Saves each camera session as numbers only, on this computer. No images, no name, nothing about the person.
const fs = require('node:fs');
const path = require('node:path');

const FOLDER = path.join(__dirname, '..', 'sessions'); // ignored by Git

class Recording {
  constructor(now) { this.start = now; this.packets = []; this.checks = []; this.fps = []; }
  at(t) { return Number((t - this.start).toFixed(4)); } // seconds since the camera was asked to start
  sample(m) { return [this.at(m.t), Number(m.v.toPrecision(6)), Math.round(m.confidence), m.stable ? 1 : 0]; }

  // Arrival time is kept with each packet, so a replay can be as late as the real wave was.
  addPulse(now, rate, wave) { this.packets.push({ now: this.at(now), rate: rate.map(m => this.sample(m)), wave: wave.map(m => this.sample(m)) }); }
  addCheck(now, code) { this.checks.push([this.at(now), code]); }
  addFps(now, fps) { this.fps.push([this.at(now), Number(fps.toFixed(1))]); }

  toJSON() {
    return {
      format: 1,
      started: new Date(this.start * 1000).toISOString(),
      columns: { rate: ['t', 'beatsPerMinute', 'confidence', 'stable'], wave: ['t', 'value', 'confidence', 'stable'], checks: ['t', 'validationCode'], fps: ['t', 'framesPerSecond'] },
      packets: this.packets,
      checks: this.checks,
      fps: this.fps,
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

module.exports = { Recording };
