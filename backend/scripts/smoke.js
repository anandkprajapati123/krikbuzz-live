import {strict as assert} from 'node:assert';
import {setTimeout as pause} from 'node:timers/promises';
import {testOrigin} from './test-origin.js';
const base = testOrigin() + '/api/';
async function read(path, signal = AbortSignal.timeout(10000)) {
  const response = await fetch(base + path, {signal});
  assert.equal(response.status, 200, path + ' returned HTTP ' + response.status);
  return response.json();
}
async function matchSeq(signal) {
  const {matches} = await read('matches', signal);
  const demo = matches.find(match => match.id === 'demo');
  assert.ok(demo && Number.isSafeInteger(demo.seq) && demo.seq >= 0, 'Missing demo or invalid seq');
  return demo.seq;
}

assert.deepEqual(await read('health'), {status: 'ok'});
const first = await matchSeq();
console.log('Starting at seq', first);
// Two deliveries can take up to 6s. Poll the in-memory score, then check stored replay once.
const started = performance.now();
const deadline = AbortSignal.timeout(8000);
let latest = first;
while (latest < first + 2 && !deadline.aborted) {
  try {
    await pause(400, undefined, {signal: deadline});
    const seq = await matchSeq(deadline);
    assert.ok(seq >= latest, 'Match sequence went backwards from ' + latest + ' to ' + seq);
    if (seq > latest) console.log('Scoreboard seq', seq, 'after', Math.round(performance.now() - started), 'ms');
    latest = seq;
  } catch (error) {
    if (!deadline.aborted) throw error;
    break;
  }
}
const {balls} = await read('matches/demo/balls?since=' + first);
console.log('Scoreboard', first, '->', latest, '| Replay returned', balls.length, 'new balls');
assert.ok(latest >= first + 2,
  'Scoreboard did not advance by two balls in 8s. Check npm start logs for simulator or database errors.');
assert.ok(balls.length >= latest - first, 'Replay is missing deliveries already on the scoreboard.');
balls.forEach((b, i) => {
  assert.equal(b.seq, first + 1 + i);
  assert.equal(b.type, 'ball');
  console.log('Delivery', b.seq, b.batter, b.outcome);
  if (i > 0) {
    const gap = Date.parse(b.timestamp) - Date.parse(balls[i - 1].timestamp);
    console.log('Delivery timestamp gap', gap, 'ms');
    assert.ok(gap >= 0 && gap <= 3000, 'Expected consecutive deliveries no more than 3000 ms apart.');
  }
});
console.log('PASS: health, demo match, automatic deliveries and ordered replay.');
