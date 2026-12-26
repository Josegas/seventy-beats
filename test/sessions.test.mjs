import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const { Recording } = createRequire(import.meta.url)('../src/sessions.js');

const folder = () => fs.mkdtempSync(path.join(os.tmpdir(), 'seventy-beats-'));

test('a saved session keeps the readings and when they arrived', () => {
  const dir = folder(), r = new Recording(1000);
  r.addCheck(1000.5, 5);
  r.addFps(1001, 29.97);
  r.addPulse(1010, [{ t: 1008.6, v: 71.8, confidence: 94.6, stable: true }], [{ t: 1008.6, v: .1234567, confidence: 95, stable: false }]);
  r.addPush(1010.5, true);
  r.addNote(1010.6, 'tap');
  const file = r.save(dir);
  assert.match(path.basename(file), /^\d{4}-\d\d-\d\d_\d\d-\d\d-\d\d\.json$/);
  const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
  assert.deepEqual(saved.packets, [{ now: 10, rate: [[8.6, 71.8, 95, 1]], wave: [[8.6, .123457, 95, 0]] }]);
  assert.deepEqual([saved.checks, saved.fps, saved.pushes, saved.notes], [[[.5, 5]], [[1, 30]], [[10.5, 1]], [[10.6, 'tap']]]);
  if (process.platform !== 'win32') assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  fs.rmSync(dir, { recursive: true });
});

test('an empty session leaves no file', () => {
  const dir = folder();
  assert.equal(new Recording(1000).save(dir), null);
  assert.deepEqual(fs.readdirSync(dir), []);
  fs.rmSync(dir, { recursive: true });
});
