// Puts the face where SmartSpectra wants it, so people do not have to move.
// SmartSpectra reads nothing while a face is too low, too high, to one side, or without room for the chest under it.
// Of 20 people filmed by a webcam it refused 13, because their chest did not fit (see RESULTS.md).
// So the camera's picture is placed inside another frame, with plain gray around it. Its colors never change.
// It also keeps its size: a face drawn smaller gave a dirtier pulse. Only a person who sits extremely near, or far, is resized.

const OK = 0, SIDE = 3, SIZE = 4, NO_CHEST = 7, CLOSE = 13, FAR = 14, HIGH = 15, LOW = 16;
const FRAMING = new Set([SIDE, SIZE, NO_CHEST, CLOSE, FAR, HIGH, LOW]); // the warnings that a better place can solve

// The frame. Its size must never change during a session: SmartSpectra compares each frame with the one before, and a
// different size closes the whole app.
const WIDTH = 640, HEIGHT = 720;
// SmartSpectra looks at the whole frame to say "too dark". With black around the picture it said so to a well lit face
const EMPTY = new Uint32Array(Uint8Array.of(110, 110, 110, 255).buffer)[0];
// The face, as parts of the frame: how far down its middle goes, and the height, from forehead to chin, that is good as it is.
// A smaller face is drawn FAR_FACE high, and a bigger one BIG high
const MIDDLE = .36, SMALL = .163, FAR_FACE = .22, BIG = .42;
const VERDICT = .35;  // seconds that SmartSpectra gets to answer after a change. It needs less than 0.1
const SLOW = .5;      // pixels per frame while following a person who moved. It says "hold still" at 1.5, and after any jump

const middle = list => list.toSorted((a, b) => a - b)[list.length >> 1];
const within = (x, low, high) => Math.min(high, Math.max(low, x));

// For a face, given in pixels of the camera's picture: where the picture goes inside the frame, and how much bigger or smaller
const scaleFor = (size, big = BIG) => { const part = size / HEIGHT; return within(part > big ? big / part : part < SMALL ? FAR_FACE / part : 1, .35, 2.5); };
const viewFor = ({ x, y, size }, big = BIG, scale = scaleFor(size, big)) => ({ scale, x: Math.round(WIDTH / 2 - scale * x), y: Math.round(MIDDLE * HEIGHT - scale * y) });

class Framing {
  constructor(width = 640, height = 480) { this.width = width; this.height = height; this.clear(); }

  clear() {
    this.guess = { x: this.width / 2, y: .5 * this.height, size: .31 * this.height }; // a person at a laptop
    this.view = viewFor(this.guess); this.sent = []; this.seen = []; this.face = null; this.big = BIG;
    this.code = null; this.codeAt = this.movedAt = -Infinity; this.settled = false; this.last = null; this.step = 1; this.sides = 0;
  }

  said(code, now) { if (code !== this.code) { this.code = code; this.codeAt = now; } }

  // The points of the face, in pixels of the frame that was sent at that time
  saw(points, t) {
    const view = this.sent.findLast(s => s.t <= t + .002)?.view ?? this.view;
    let left = Infinity, right = -Infinity, top = Infinity, bottom = -Infinity;
    for (const { x, y } of points) { left = Math.min(left, x); right = Math.max(right, x); top = Math.min(top, y); bottom = Math.max(bottom, y); }
    if (!(bottom > top)) return;
    this.seen.push({ x: ((left + right) / 2 - view.x) / view.scale, y: ((top + bottom) / 2 - view.y) / view.scale, size: (bottom - top) / view.scale });
    if (this.seen.length > 9) this.seen.shift();
    // The first points after a change can be wrong, so this takes the middle of several
    if (this.seen.length >= 5) this.face = { x: middle(this.seen.map(f => f.x)), y: middle(this.seen.map(f => f.y)), size: middle(this.seen.map(f => f.size)) };
  }

  // How far the face is from its place, as parts of the frame. size: 1 is right
  fit({ x, y, size }) { const v = this.view; return { side: (v.scale * x + v.x) / WIDTH - .5, down: (v.scale * y + v.y) / HEIGHT - MIDDLE, size: v.scale / scaleFor(size, this.big) }; }

  // For every frame: where the camera's picture goes. t: when the frame was taken
  place(t, now = t) {
    if (FRAMING.has(this.code)) {
      if (now - this.codeAt > .15 && now - this.movedAt > VERDICT) this.search(now);
    } else if (this.code === OK && this.face) {
      const { side, down, size } = this.fit(this.face), off = Math.max(Math.abs(side) / .15, Math.abs(down) / .1, Math.abs(Math.log(size)) / .4);
      if (!this.settled) { this.settled = true; if (off > 1) this.move(this.face, now); } // the pulse is not there yet, so a jump costs nothing
      else if (off > 1.6 || this.following && off > .4) this.follow();
      else this.following = false;
    }
    this.sent.push({ t, view: this.view });
    if (this.sent.length > 60) this.sent.shift();
    return this.view;
  }

  move(guess, now, scale) {
    this.guess = { x: within(guess.x, 0, this.width), y: within(guess.y, 0, this.height), size: within(guess.size, .12 * this.height, .9 * this.height) };
    this.view = viewFor(this.guess, this.big, scale); this.movedAt = now; this.seen = []; this.following = false;
  }

  // A person who slides on the chair is followed slowly, like a hand that turns the camera
  follow() {
    this.following = true;
    this.turn = (this.turn ?? 0) + SLOW;
    if (this.turn < 1) return; // whole pixels only
    this.turn = 0;
    const { scale, x, y } = this.view, step = d => Math.abs(d) < 1 ? 0 : Math.sign(d);
    this.view = { scale, x: x + step(WIDTH / 2 - scale * this.face.x - x), y: y + step(MIDDLE * HEIGHT - scale * this.face.y - y) };
  }

  // SmartSpectra refuses this place. Its reason says which way to go. The last face seen is the best first try
  search(now) {
    const g = { ...(this.face ?? this.guess) }, near = this.code === CLOSE || this.code === NO_CHEST, turned = this.last && [HIGH, LOW].includes(this.last) && [HIGH, LOW].includes(this.code) && this.last !== this.code;
    let { scale } = this.view;
    if (this.face) { if (near) this.big = Math.max(.2, .8 * scale * g.size / HEIGHT); this.face = null; this.settled = false; const { side, down, size } = this.fit(g); if (Math.max(Math.abs(side) / .04, Math.abs(down) / .03, Math.abs(Math.log(size)) / .15) > 1) return this.move(g, now); }
    this.step = turned ? this.step / 2 : 1;
    const jump = .18 * this.height * this.step;
    if (this.code === LOW) g.y += jump;
    if (this.code === HIGH) g.y -= jump;
    if (near && scale > .45) scale /= 1.25;
    else if (near) g.y += jump; // it cannot be a bigger face: it must be lower
    if (this.code === FAR || this.code === SIZE) scale = Math.min(2.5, 1.3 * scale);
    if (this.code === SIDE) { const k = ++this.sides; g.x = this.width / 2 + (k % 2 ? 1 : -1) * Math.ceil((k - 1) % 6 / 2 + .5) * .16 * this.width; }
    this.last = this.code;
    this.move(g, now, scale);
  }
}

// Draws the picture into a frame with gray around it. Four bytes per pixel. At its own size the rows are copied as they are.
function compose(picture, width, height, { scale, x, y }, frame = Buffer.alloc(WIDTH * HEIGHT * 4)) {
  const out = new Uint32Array(frame.buffer, frame.byteOffset, WIDTH * HEIGHT).fill(EMPTY);
  const from = Math.max(0, x), to = Math.min(WIDTH, x + Math.floor(scale * width)), last = Math.min(HEIGHT, y + Math.floor(scale * height));
  if (to <= from) return frame;
  if (scale === 1) {
    for (let row = Math.max(0, y); row < last; row++) frame.set(picture.subarray(((row - y) * width + from - x) * 4, ((row - y) * width + to - x) * 4), (row * WIDTH + from) * 4);
    return frame;
  }
  if (scale < 1) return shrink(picture, width, height, scale, frame, { x, y, from, to, last });
  // Bigger: whole pixels, four bytes at once
  const pixels = new Uint32Array(picture.buffer, picture.byteOffset, width * height);
  const columns = Int32Array.from({ length: to - from }, (_, i) => Math.floor((from + i - x + .5) / scale));
  for (let row = Math.max(0, y); row < last; row++) {
    const line = Math.floor((row - y + .5) / scale) * width;
    for (let i = 0, at = row * WIDTH + from; i < columns.length; i++, at++) out[at] = pixels[line + columns[i]];
  }
  return frame;
}

// Smaller: every pixel of the camera counts the same. The pulse changes the color of a face by less than 1%, so to skip
// pixels is to lose part of it. Each one gives its color to the one or two new pixels that it covers, in both directions.
function shrink(picture, width, height, scale, frame, { x, y, from, to, last }) {
  const wide = 3 * (Math.floor(scale * width) + 2), line = new Float32Array(wide); let now = new Float32Array(wide), next = new Float32Array(wide);
  const split = i => { const start = i * scale, first = Math.floor(start), part = Math.min(scale, first + 1 - start); return [first, part, scale - part]; };
  const columns = Array.from({ length: width }, (_, i) => split(i)), to3 = Int32Array.from(columns, c => 3 * c[0]), here = Float32Array.from(columns, c => c[1]), there = Float32Array.from(columns, c => c[2]);
  for (let j = 0, at = 0; j < height; j++) {
    const [first, part, rest] = split(j), row = y + first;
    if (row >= last) break;
    line.fill(0);
    for (let i = 0; i < width; i++, at += 4) {
      const k = to3[i], a = here[i], b = there[i], red = picture[at], green = picture[at + 1], blue = picture[at + 2];
      line[k] += a * red; line[k + 1] += a * green; line[k + 2] += a * blue;
      line[k + 3] += b * red; line[k + 4] += b * green; line[k + 5] += b * blue;
    }
    for (let k = 0; k < wide; k++) { now[k] += part * line[k]; next[k] += rest * line[k]; }
    if (split(j + 1)[0] === first && j + 1 < height) continue;
    if (row >= 0) for (let c = from, k = 3 * (from - x), q = (row * WIDTH + from) * 4; c < to; c++, k += 3, q += 4) { frame[q] = now[k] + .5; frame[q + 1] = now[k + 1] + .5; frame[q + 2] = now[k + 2] + .5; frame[q + 3] = 255; }
    [now, next] = [next, now]; next.fill(0);
  }
  return frame;
}

module.exports = { Framing, compose, viewFor, WIDTH, HEIGHT };
