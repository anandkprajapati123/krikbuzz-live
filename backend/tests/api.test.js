import {createModel} from '../src/services/llm.js';
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {connectDatabase} from '../src/database.js';
import {createApp} from '../src/app.js';
import {createSimulator} from '../src/services/simulator.js';
import {User, Ball} from '../src/models/index.js';

let close, server, simulator, base;
before(async () => {
  close = await connectDatabase({temporary: true});
  simulator = await createSimulator();
  server = createApp(simulator, randomBytes(48).toString('hex'), {model: createModel({})}).listen(0, '127.0.0.1');
  await once(server, 'listening');
  base = 'http://127.0.0.1:' + server.address().port;
});
after(async () => {
  server?.close();
  await simulator?.stop();
  await close?.();
});
async function request(path, body, token) {
  const result = await fetch(base + '/api' + path, {
    method: body ? 'POST' : 'GET',
    headers: {'Content-Type': 'application/json', ...(token && {Authorization: 'Bearer ' + token})},
    body: JSON.stringify(body)
  });
  return {status: result.status, data: await result.json()};
}

test('public health, match ID, replay validation and unknown matches', async () => {
  assert.deepEqual((await request('/health')).data, {status: 'ok'});
  assert.equal((await request('/matches')).data.matches[0].id, 'demo');
  assert.equal((await request('/matches/unknown/balls')).status, 404);
  for (const s of ['-1', '2.5', 'xyz', '1&since=2']) {
    assert.equal((await request('/matches/demo/balls?since=' + s)).status, 400);
  }
});
test('signup, login, hashed password, duplicate rejection and server-side role enforcement', async () => {
  const form = {email: 'fan@example.test', name: 'Fan', password: randomBytes(16).toString('hex'), role: 'admin'};
  const endpoint = '/matches/demo/simulate';
  assert.equal((await request('/auth/signup', {})).status, 400);
  const signup = await request('/auth/signup', form);
  assert.equal(signup.status, 201);
  assert.ok(signup.data.token);
  assert.equal(signup.data.user.role, 'fan');
  assert.equal(signup.data.user.passwordHash, undefined);
  const doc = await User.findOne({email: form.email}).select('+passwordHash');
  assert.match(doc.passwordHash, /^\$2/);
  assert.equal((await request('/auth/signup', {...form, email: form.email.toUpperCase()})).status, 409);
  assert.equal((await request('/auth/login', {...form, password: 'wrongpass'})).status, 401);
  const login = await request('/auth/login', {email: form.email, password: form.password});
  assert.equal(login.status, 200);
  const token = login.data.token;
  assert.equal((await request(endpoint, {})).status, 401);
  assert.equal((await request(endpoint, {}, 'bad-token')).status, 401);
  assert.equal((await request(endpoint, {}, token)).status, 403);
  await User.updateOne({email: form.email}, {role: 'admin'});
  const accepted = await request(endpoint, {}, token);
  assert.equal(accepted.status, 200);
  assert.equal(accepted.data.type, 'ball');
  await User.updateOne({email: form.email}, {role: 'fan'});
  assert.equal((await request(endpoint, {}, token)).status, 403);
});
test('concurrent tick calls share one write and replay excludes since', async () => {
  const before = simulator.snapshot().seq;
  await Promise.all([simulator.tick(), simulator.tick()]);
  await simulator.tick();
  const response = await request('/matches/demo/balls?since=' + before);
  assert.deepEqual(response.data.balls.map(b => b.seq), [before+1, before+2]);
  assert.ok(response.data.balls.every(b => b.type === 'ball'));
  assert.deepEqual((await request('/matches/demo/balls?since=' + (before+2))).data, {balls: []});
});
test('restarting simulator after a full match restores the exact score and sequence', async () => {
  for (let n = 0; n < 100; n++) await simulator.tick();
  assert.ok(simulator.snapshot().roundId > 1);
  const resumed = await createSimulator();
  assert.deepEqual(resumed.snapshot(), simulator.snapshot());
  const next = await resumed.tick();
  assert.equal(next.seq, simulator.snapshot().seq + 1);
  assert.equal(await Ball.countDocuments(), next.seq);
});
