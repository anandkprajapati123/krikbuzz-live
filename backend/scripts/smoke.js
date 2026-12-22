import {strict as assert} from 'node:assert';
import {setTimeout as pause} from 'node:timers/promises';
import dotenv from 'dotenv';
dotenv.config({quiet: true});
const base = 'http://127.0.0.1:' + (process.env.PORT || 5000) + '/api/';
async function read(path) {
  const response = await fetch(base + path);
  assert.equal(response.status, 200);
  return response.json();
}
assert.deepEqual(await read('health'), {status: 'ok'});
const first = (await read('matches')).matches[0];
assert.equal(first.id, 'demo');
console.log('Starting at seq', first.seq);
await pause(5600);
const {balls} = await read('matches/demo/balls?since=' + first.seq);
assert.ok(balls.length >= 2, 'Expected at least two new balls. Check that the simulator is running.');
balls.forEach((b, i) => {
  assert.equal(b.seq, first.seq + 1 + i);
  assert.equal(b.type, 'ball');
  console.log('Delivery', b.seq, b.batter, b.outcome);
});
console.log('PASS: health, demo match, automatic deliveries and ordered replay.');
