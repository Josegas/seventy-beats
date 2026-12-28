// Placing the face, with a pretend SmartSpectra that refuses bad places like the real one.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const { Framing, compose, viewFor, WIDTH, HEIGHT } = createRequire(import.meta.url)('../src/framing.js');
const WIDE = 640, TALL = 480, FPS = 30;
const place = (face, { scale, x, y }, height = HEIGHT) => ({ x: (scale * face.x + x) / WIDTH, y: (scale * face.y + y) / height, size: scale * face.size / height });
// The limits of the real one, measured by sliding and growing a picture until it complained: the whole face inside the frame, and
// room for the chest under the chin. It gives one reason at a time, and no face points until the place is right.
function verdict(face, view, height) {
  const { x, y, size } = place(face, view, height);
  const room = 1 - y - size / 2, half = .45 * size * (height ?? HEIGHT) / WIDTH;
  return size > .5 ? 13 : size < .12 ? 14 : Math.abs(x - .5) + half > .5 ? 3 : y - size / 2 < 0 ? 15 : room < .3 * size ? 16 : room < .12 + .6 * size ? 7 : 0;
}
const points = ({ x, y, size }, v) => [-1, 1].map(s => ({ x: v.scale * (x + s * .4 * size) + v.x, y: v.scale * (y + s * .5 * size) + v.y }));
// Runs the camera and says what SmartSpectra answered to every frame, one frame later
function run(faceAt, seconds, framing = new Framing(WIDE, TALL)) {
  const codes = [], views = [];
  let sent = null;
  for (let i = 0; i < seconds * FPS; i++) {
    const t = i / FPS;
    if (sent) {
      const code = verdict(sent.face, sent.view);
      framing.said(code, t);
      if (code === 0) framing.saw(points(sent.face, sent.view), sent.t);
      codes.push(code);
    }
    sent = { t, face: faceAt(t), view: framing.place(t) };
    views.push(sent.view);
  }
  return { codes, views, framing, solved: codes.findIndex((c, i) => codes.slice(i).every(d => d === 0)) / FPS };
}
let seed = 7;
const random = (from, to) => { seed = (seed * 16807) % 2147483647; return from + (to - from) * seed / 2147483647; };
const people = Array.from({ length: 2000 }, () => ({ size: random(75, 300), x: random(.15, .85) * WIDE, y: random(.15, .9) * TALL }));

test('people sit where they want: the app finds a place that SmartSpectra accepts, in about a second', () => {
  const asTheyAre = people.filter(p => verdict(p, { scale: 1, x: 0, y: 0 }, TALL) === 0).length / people.length;
  const times = people.map(p => run(() => p, 5).solved).sort((a, b) => a - b), failed = times.filter(t => t < 0).length;
  assert.ok(asTheyAre < .5, `the pretend SmartSpectra accepts ${Math.round(100 * asTheyAre)}% without help, so this proves little`);
  assert.ok(failed / people.length < .01, `${failed} of ${people.length} were never accepted`);
  assert.ok(times[Math.floor(.95 * times.length)] < 2.5, `one in 20 waits ${times[Math.floor(.95 * times.length)].toFixed(1)} s`);
});

test('a good place is left alone, so the pulse is never disturbed', () => {
  const { views, codes } = run(t => ({ x: 322 + 6 * Math.sin(t), y: 236 + 5 * Math.sin(1.7 * t), size: 150 + 2 * Math.sin(.6 * t) }), 60);
  assert.ok(codes.every(c => c === 0));
  assert.ok(new Set(views.map(v => JSON.stringify(v))).size <= 2, 'the picture kept moving');
});

test('a person who slides away is followed slowly, before SmartSpectra complains', () => {
  const { views, codes } = run(t => ({ x: 320 + (t > 10 ? Math.min(270, 25 * (t - 10)) : 0), y: 240 + (t > 25 ? Math.min(200, 20 * (t - 25)) : 0), size: 150 }), 45);
  assert.ok(codes.slice(60).every(c => c === 0), 'it lost the person');
  views.slice(60).forEach((v, i) => { if (i) assert.ok(Math.abs(v.x - views[i + 59].x) <= 1 && Math.abs(v.y - views[i + 59].y) <= 1 && v.scale === views[i + 59].scale, 'a jump during the ride'); });
});

test('after a jump in the chair it goes back to the last face it saw', () => {
  const { codes } = run(t => t < 10 ? { x: 90, y: 210, size: 150 } : { x: 560, y: 330, size: 170 }, 20);
  const lost = codes.slice(10 * FPS).filter(c => c !== 0).length / FPS;
  assert.ok(lost > 0 && lost < 2.5, `${lost.toFixed(1)} s without a good place`);
});

const at = (frame, wide, x, y) => frame.readUInt32LE((y * wide + x) * 4);
const picture = (w, h) => { const b = Buffer.alloc(w * h * 4); for (let i = 0; i < w * h; i++) b.writeUInt32LE(i + 1, i * 4); return b; };

test('the picture goes into the frame without changing a pixel, also when a part falls outside, and the rest is gray', () => {
  const gray = Buffer.from([110, 110, 110, 255]).readUInt32LE();
  const small = picture(300, 200);
  for (const [x, y] of [[20, 30], [-50, -20], [500, 640], [170, -120]]) {
    const frame = compose(small, 300, 200, { scale: 1, x, y }, Buffer.alloc(WIDTH * HEIGHT * 4, 255));
    assert.equal(frame.length, WIDTH * HEIGHT * 4);
    for (let row = 0; row < HEIGHT; row += 7) for (let column = 0; column < WIDTH; column += 3) {
      const inside = column >= x && column < x + 300 && row >= y && row < y + 200;
      assert.equal(at(frame, WIDTH, column, row), inside ? at(small, 300, column - x, row - y) : gray);
    }
  }
});

test('a near face is drawn smaller and a far one bigger, always in a frame of the same size', () => {
  const near = viewFor({ x: 330, y: 260, size: 400 }), far = viewFor({ x: 330, y: 200, size: 70 });
  assert.ok(near.scale < .8 && far.scale > 2);
  for (const [view, y] of [[near, 260], [far, 200]]) {
    const dot = Buffer.alloc(WIDE * TALL * 4, 0); // a white square of 9 pixels where the face is
    for (let row = y - 4; row <= y + 4; row++) for (let column = 326; column <= 334; column++) dot.fill(255, (row * WIDE + column) * 4, (row * WIDE + column) * 4 + 4);
    const frame = compose(dot, WIDE, TALL, view);
    assert.equal(frame.length, WIDTH * HEIGHT * 4);
    assert.ok(frame[(Math.round(.36 * HEIGHT) * WIDTH + WIDTH / 2) * 4] > 200, 'the face is not in its place');
  }
  for (const size of [120, 150, 220, 300]) assert.equal(viewFor({ x: 320, y: 240, size }).scale, 1, 'a usual face must keep its own pixels');
});

test('a smaller picture uses every pixel of the camera, and each one counts the same', () => {
  const view = { scale: .539, x: 134, y: 148 }, sum = f => { let s = 0; for (let i = 1; i < f.length; i += 4) s += f[i]; return s; };
  const flat = Buffer.alloc(WIDE * TALL * 4, 90), plain = compose(flat, WIDE, TALL, view), base = sum(plain);
  assert.ok(plain.subarray((300 * WIDTH + 200) * 4, (300 * WIDTH + 260) * 4).every((v, i) => v === (i % 4 === 3 ? 255 : 90)), 'a flat color stays flat');
  const adds = [];
  for (let k = 0; k < 40; k++) { // four neighbors by four, a bit brighter: the same total wherever they are
    const f = Buffer.from(flat), x = 100 + 11 * k, y = 60 + 9 * k; for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) f[((y + r) * WIDE + x + c) * 4 + 1] += 100;
    adds.push(sum(compose(f, WIDE, TALL, view)) - base);
  }
  const right = 1600 * .539 ** 2; assert.ok(adds.every(a => Math.abs(a - right) < .02 * right), `${Math.min(...adds)} to ${Math.max(...adds)}, not ${right.toFixed(0)}`);
});

test('a near person keeps the full size as soon as SmartSpectra accepts it', () => {
  const { views, codes, solved } = run(() => ({ x: 345, y: 206, size: 294 }), 20); // the fourteenth ride, where it was drawn at half the size
  assert.ok(views.every(v => v.scale === 1) && solved < .5 && codes.slice(30).every(c => c === 0));
});
