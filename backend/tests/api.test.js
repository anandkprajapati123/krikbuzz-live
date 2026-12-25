import {createModel} from '../src/services/llm.js';
import {test, before, after} from 'node:test';
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {randomBytes} from 'node:crypto';
import {connectDatabase} from '../src/database.js';
import {createApp} from '../src/app.js';
import {createSimulator} from '../src/services/simulator.js';
import {User, Ball, BrowserSession} from '../src/models/index.js';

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

const web = '/auth/browser/';
const form = () => ({
  email: randomBytes(10).toString('hex') + '@example.test',
  password: randomBytes(16).toString('hex'),
  name: 'Reload test',
});
async function browser(path, {body, cookie, userId, headers} = {}) {
  const r = await fetch(base + '/api' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      'X-Krikbuzz-Client': 'web',
      ...(cookie && {Cookie: cookie}),
      ...(userId && {'X-Krikbuzz-User': userId}),
      ...headers
    },
    body: JSON.stringify(body)
  });
  assert.equal(r.headers.get('cache-control'), 'no-store');
  const set = r.headers.get('set-cookie') || '';
  return {status: r.status, data: await r.json(), cookie: set.split(';')[0], set};
}
test('browser login survives reload, rotates on login and is revoked on logout', async () => {
  const body = form();
  const signup = await browser(web + 'signup', {body});
  assert.equal(signup.status, 201);
  assert.equal(signup.data.token, undefined);
  assert.match(signup.set, /HttpOnly/);
  assert.match(signup.set, /SameSite=Strict/);
  assert.match(signup.set, /Max-Age=86400/);
  const restored = await browser(web + 'session', signup);
  assert.deepEqual(restored.data.user, signup.data.user);
  assert.ok(restored.data.remainingMs > 0 && restored.data.remainingMs <= signup.data.remainingMs);
  const login = await browser(web + 'login', {body, cookie: signup.cookie});
  assert.equal(login.status, 200);
  assert.notEqual(login.cookie, signup.cookie);
  assert.equal((await browser(web + 'session', signup)).data.user, null);
  assert.deepEqual((await browser(web + 'session', login)).data.user, signup.data.user);
  const out = await browser(web + 'logout', {cookie: login.cookie, body: {}});
  assert.equal(out.status, 200);
  assert.match(out.set, /Expires=Thu, 01 Jan 1970/);
  assert.equal((await browser(web + 'session', login)).data.user, null);
});
test('session requires same-origin browser headers and the current account', async () => {
  const {cookie, data} = await browser(web + 'signup', {body: form()});
  const userId = data.user.id;
  const path = '/matches/demo/predictions';
  assert.equal((await browser(path, {cookie})).status, 401);
  assert.equal((await browser(path, {cookie,userId})).status, 200);
  assert.equal((await browser(path, {cookie,userId:'wrong'})).status, 401);
  assert.equal((await browser(path, {cookie,userId,headers:{Authorization:'Bearer invalid'}})).status,401);
  assert.equal((await browser(web + 'logout',{cookie,body:{},headers:{'X-Krikbuzz-Client':''}})).status,403);
  assert.equal((await browser(web + 'logout',{cookie,body:{},headers:{'Sec-Fetch-Site':'cross-site'}})).status,403);
  assert.equal((await browser('/matches/demo/simulate',{cookie,userId,body:{}})).status,403);
  await User.updateOne({_id:userId},{role:'admin'});
  assert.equal((await browser(web + 'session',{cookie})).data.user.role,'admin');
  await User.deleteOne({_id:userId});
  assert.equal((await browser(web + 'session',{cookie})).data.user,null);
});
test('an expired session is denied even before database cleanup', async () => {
  const {cookie, data} = await browser(web + 'signup', {body: form()});
  const userId = data.user.id;
  await BrowserSession.updateOne({userId},{expiresAt:new Date(0)});
  assert.equal((await browser(web + 'session',{cookie})).data.user,null);
  assert.equal((await browser('/matches/demo/predictions',{cookie,userId})).status,401);
});
