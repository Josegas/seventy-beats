// Finds faces with pico, by Nenad Markus: https://github.com/nenadmarkus/pico and https://github.com/nenadmarkus/picojs
// MIT license, see LICENSE in this folder. This is his code for JavaScript, made shorter and changed to a module.
// It only says where a face is and how big. It does not know who anyone is.
import trees from './facefinder.js';

const bytes = Uint8Array.from(atob(trees), c => c.charCodeAt(0)), numbers = new DataView(bytes.buffer);
const depth = numbers.getInt32(8, true), count = numbers.getInt32(12, true), leaves = 2 ** depth;
const tests = new Int8Array(count * 4 * leaves), votes = new Float32Array(count * leaves), limits = new Float32Array(count);
for (let t = 0, at = 16; t < count; t++) {
  tests.set(new Int8Array(bytes.buffer, at, 4 * leaves - 4), t * 4 * leaves + 4); at += 4 * leaves - 4;
  for (let i = 0; i < leaves; i++, at += 4) votes[t * leaves + i] = numbers.getFloat32(at, true);
  limits[t] = numbers.getFloat32(at, true); at += 4;
}

// How much the square around (row, column) looks like a face. Below 0, not at all
function look(gray, width, row, column, size) {
  let sum = 0;
  for (let t = 0; t < count; t++) {
    const root = t * 4 * leaves;
    let i = 1;
    for (let d = 0; d < depth; d++) {
      const k = root + 4 * i;
      i = 2 * i + (gray[((256 * row + tests[k] * size) >> 8) * width + ((256 * column + tests[k + 1] * size) >> 8)] <= gray[((256 * row + tests[k + 2] * size) >> 8) * width + ((256 * column + tests[k + 3] * size) >> 8)]);
    }
    sum += votes[t * leaves + i - leaves];
    if (sum <= limits[t]) return -1;
  }
  return sum - limits[count - 1];
}
const overlap = (a, b) => {
  const high = Math.min(a.y + a.size / 2, b.y + b.size / 2) - Math.max(a.y - a.size / 2, b.y - b.size / 2), wide = Math.min(a.x + a.size / 2, b.x + b.size / 2) - Math.max(a.x - a.size / 2, b.x - b.size / 2);
  const both = Math.max(0, high) * Math.max(0, wide);
  return both / (a.size ** 2 + b.size ** 2 - both);
};

// gray: brightness of each pixel, row by row. Returns the faces, the surest first: [{ x, y, size, sure }], in pixels
export function findFaces(gray, width, height, { smallest = 40, largest = Math.min(width, height), step = .1, grow = 1.1 } = {}) {
  const seen = [], faces = [];
  for (let size = smallest; size <= largest; size *= grow) {
    const move = Math.max(1, Math.floor(step * size)), edge = Math.floor(size / 2 + 1);
    for (let y = edge; y <= height - edge; y += move) for (let x = edge; x <= width - edge; x += move) { const sure = look(gray, width, y, x, Math.floor(size)); if (sure > 0) seen.push({ x, y, size, sure }); }
  }
  seen.sort((a, b) => b.sure - a.sure);
  while (seen.length) { // the same face is found many times: join them
    const first = seen[0], same = seen.filter(s => overlap(first, s) > .2), mean = key => same.reduce((sum, s) => sum + s[key], 0) / same.length;
    faces.push({ x: mean('x'), y: mean('y'), size: mean('size'), sure: same.reduce((sum, s) => sum + s.sure, 0) });
    for (const s of same) seen.splice(seen.indexOf(s), 1);
  }
  return faces.sort((a, b) => b.sure - a.sure);
}
