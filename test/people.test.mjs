// 18 real people from a public collection, against the sensor on their finger. See scripts/people.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { read, ridePerson, total } from '../scripts/people.mjs';

const people = read(), results = people.map(p => ridePerson(p)), all = total(results);

test('for most people the app pushes once for each heartbeat of the finger sensor', () => {
  assert.equal(all.people, 18);
  assert.ok(all.within1 >= 16, `${all.within1} of ${all.people}`);
});

test('the pushes land on the beat, clearly better than a metronome at the same pace', () => {
  assert.ok(all.onTime / all.clear > .78, `${all.onTime} of ${all.clear}`);
  assert.ok(all.onTime / all.metronome > 1.1, `metronome ${all.metronome}`);
});

test('the file has numbers only', () => {
  for (const p of people) assert.deepEqual(Object.keys(p).sort(), ['age', 'checks', 'finger', 'id', 'packets', 'seconds', 'sex', 'state', 'strip']);
});
