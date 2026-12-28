// Where the face is, and how the light falls on it. Only numbers come out of here.
import { findFaces } from './pico/pico.js';

const SURE = 8;    // pico's own points. In 7,277 pictures of 20 people, almost every real face got 60 or more, and nothing else got 5
const LOST = 1.5;  // seconds without a face before it is gone
const BURNED = 250; // a red, green or blue this high has no more room, so a heartbeat cannot change it
export const RING = { x: .5, y: .45, size: .5 }; // before the first face, it looks where a face usually is

export class Sight {
  constructor() { this.clear(); }
  clear() { this.face = null; this.seenAt = -Infinity; this.light = null; this.burned = 0; }

  // pixels: red, green, blue and one more, for each point. t in seconds
  look(t, pixels, width, height) {
    const gray = new Uint8Array(width * height);
    for (let i = 0, at = 0; i < gray.length; i++, at += 4) gray[i] = (77 * pixels[at] + 150 * pixels[at + 1] + 29 * pixels[at + 2]) >> 8;
    const faces = findFaces(gray, width, height, { smallest: 32 }).filter(f => f.sure > SURE).map(f => ({ x: f.x / width, y: f.y / height, size: f.size / height }));
    // With two people, it stays with the first one
    const mine = this.face && faces.find(f => Math.hypot((f.x - this.face.x) * width / height, f.y - this.face.y) < .5 * this.face.size), found = mine ?? faces[0];
    if (found) {
      this.face = mine ? { x: .6 * this.face.x + .4 * mine.x, y: .6 * this.face.y + .4 * mine.y, size: .6 * this.face.size + .4 * mine.size } : found;
      this.seenAt = t;
    } else if (t - this.seenAt > LOST) this.face = null;

    const { x, y, size } = this.face ?? RING, high = .55 * size * height, wide = .42 * size * height;
    let sum = 0, burned = 0, n = 0;
    for (let row = Math.max(0, Math.round(y * height - high)); row < Math.min(height, y * height + high); row++) for (let column = Math.max(0, Math.round(x * width - wide)); column < Math.min(width, x * width + wide); column++) {
      if (((column - x * width) / wide) ** 2 + ((row - y * height) / high) ** 2 > 1) continue;
      const i = row * width + column, at = 4 * i;
      n++; sum += gray[i]; burned += pixels[at] >= BURNED || pixels[at + 1] >= BURNED || pixels[at + 2] >= BURNED;
    }
    this.light = n ? sum / n : null; this.burned = n ? burned / n : 0;
    return this.face;
  }
}
