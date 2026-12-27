// All sound is made in code. One heartbeat is two low thumps; the blood is soft filtered noise.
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

  // speed: blood speed from HeartMotion.v(), from about 0.3 at rest to 90 at the top of a push
  flow(speed, lift = 0) {
    const x = Math.min(1, speed / 90), now = this.c.currentTime;
    this.blood.gain.setTargetAtTime(.015 + .5 * Math.pow(x, .8), now, .04);
    this.tone.frequency.setTargetAtTime(110 + 520 * x * (1 + .6 * lift), now, .05);
  }
}
