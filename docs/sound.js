// All sound is made in code. One heartbeat is two low thumps; the blood is soft filtered noise.
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24]; // notes that sound well together, two octaves

export class HeartSound {
  constructor(c = new AudioContext({ latencyHint: 'interactive' })) {
    this.c = c;
    const limit = new DynamicsCompressorNode(c, { threshold: -8, knee: 6, ratio: 8, attack: .003, release: .12 });
    this.out = new GainNode(c, { gain: .9 });
    this.out.connect(limit).connect(c.destination);

    const buffer = c.createBuffer(1, c.sampleRate * 4, c.sampleRate), d = buffer.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = new AudioBufferSourceNode(c, { buffer, loop: true });
    this.tone = new BiquadFilterNode(c, { type: 'lowpass', frequency: 120, Q: .4 });
    const soften = new BiquadFilterNode(c, { type: 'lowpass', frequency: 700, Q: .4 });
    this.blood = new GainNode(c, { gain: 0 });
    noise.connect(this.tone).connect(soften).connect(this.blood).connect(this.out);
    noise.start();

    // The breath of the lungs, to follow with closed eyes
    this.wind = new BiquadFilterNode(c, { type: 'bandpass', frequency: 500, Q: .8 });
    this.breath = new GainNode(c, { gain: 0 });
    noise.connect(this.wind).connect(this.breath).connect(this.out);
  }

  // A browser keeps sound off until the first click
  wake() { if (this.c.state === 'suspended') this.c.resume(); }

  mute(on) { this.out.gain.setTargetAtTime(on ? 0 : .9, this.c.currentTime, .02); }

  thump(at, from, to, level) {
    const c = this.c, o = new OscillatorNode(c, { type: 'sine', frequency: from }), g = new GainNode(c, { gain: 0 });
    o.frequency.setValueAtTime(from, at);
    o.frequency.exponentialRampToValueAtTime(to, at + .09);
    g.gain.setValueAtTime(0, at);
    g.gain.linearRampToValueAtTime(level, at + .006);
    g.gain.setTargetAtTime(0, at + .012, .1);
    o.connect(g).connect(this.out);
    o.start(at);
    o.stop(at + .8);
  }

  // period: seconds between beats. The second thump comes sooner when the heart is fast.
  // lift: 0 with a calm pulse, 1 with a fast one. A fast heart beats harder and higher.
  // knock: adds a higher part. The speakers of a laptop or a phone lose the low one, and in the game you must hear it.
  beat(period = .86, lift = 0, knock = false) {
    const now = this.c.currentTime;
    this.thump(now, 92 + 14 * lift, 46, 1);
    if (lift > .05) this.thump(now, 190, 95, .45 * lift);
    if (knock) this.thump(now, 520, 260, .4);
    this.thump(now + Math.min(.32, Math.max(.18, .38 * period)), 118, 64, .5);
  }

  // One heartbeat in the lungs: a soft note in the ear of its side, higher when that heart is faster.
  // side: -1 left, 1 right. height: from -1, its slowest, to 1, its fastest
  note(side, height) {
    const c = this.c, now = c.currentTime, step = SCALE[Math.round((Math.min(1.2, Math.max(-1.2, height)) + 1.2) / 2.4 * (SCALE.length - 1))], pitch = 220 * 2 ** (step / 12);
    const g = new GainNode(c, { gain: 0 }), ear = new StereoPannerNode(c, { pan: .85 * side });
    g.gain.setValueAtTime(0, now); g.gain.linearRampToValueAtTime(.3, now + .008); g.gain.setTargetAtTime(0, now + .02, .16);
    g.connect(ear).connect(this.out);
    for (const [times, level] of [[1, 1], [2, .28]]) { const o = new OscillatorNode(c, { frequency: pitch * times }), part = new GainNode(c, { gain: level }); o.connect(part).connect(g); o.start(now); o.stop(now + 1.2); }
  }

  // level: how full the lungs are, from 0 to 1. moving: how fast the air moves, from 0 to 1. Air that goes in sounds higher
  air(level, moving, inward) {
    const now = this.c.currentTime;
    this.breath.gain.setTargetAtTime(.34 * moving, now, .08);
    this.wind.frequency.setTargetAtTime((inward ? 620 : 420) + 520 * level, now, .08);
  }

  // speed: blood speed from HeartMotion.v(), from about 0.3 at rest to 90 at the top of a push
  flow(speed, lift = 0) {
    const x = Math.min(1, speed / 90), now = this.c.currentTime;
    this.blood.gain.setTargetAtTime(.015 + .5 * Math.pow(x, .8), now, .04);
    this.tone.frequency.setTargetAtTime(110 + 520 * x * (1 + .6 * lift), now, .05);
  }
}
