import {createModel} from '../src/services/llm.js';
import { test, after, before } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { setTimeout as pause } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { createApp } from '../src/app.js';
import { attachHub } from '../src/websocket/hub.js';
import { createSimulator } from '../src/services/simulator.js';
import { pointsFor } from '../src/services/predictionRules.js';
import { createModerator } from '../src/services/moderation.js';
import { connectDatabase } from '../src/database.js';
import { Chat, Prediction } from '../src/models/index.js';

let stop, close, server, sim, base, fan, second, third;
let time = 100000;
let outcome = '0';
const moderator = createModerator({});
const key = randomBytes(48).toString('hex');
const events = [];
async function api(path, body, token) {
  const response = await fetch(base + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: {
      'Content-Type': 'application/json',
      ...(token && { Authorization: 'Bearer ' + token }),
    },
    body: JSON.stringify(body),
  });
  return { status: response.status, data: await response.json() };
}
async function register(name) {
  const response = await api('auth/signup', {
    name,
    email: name + '@example.test',
    password: randomBytes(18).toString('hex'),
  });
  assert.equal(response.status, 201);
  return response.data.token;
}
const route = (path, body, token) => api('matches/demo/' + path, body, token);
const pick = (token, over, bucket = '0-5', innings = 1) =>
  route('predictions', { innings, over, bucket }, token);
const send = (token, text) => route('chat', { text }, token);
async function play(ball) {
  outcome = ball;
  await sim.tick();
}
async function eventOf(type) {
  for (let n = 0; n < 100; n++) {
    if (events.find((e) => e.type === type)) return events.find((e) => e.type === type);
    await pause(10);
  }
  assert.fail('Missing event ' + type);
}
before(async () => {
  close = await connectDatabase({ temporary: true });
  sim = await createSimulator(() => outcome);
  server = createApp(sim, key, { model: createModel({}), moderator, clock: () => time }).listen(0, '127.0.0.1');
  await once(server, 'listening');
  stop = attachHub(server, sim);
  base = 'http://127.0.0.1:' + server.address().port;
  [fan, second, third] = await Promise.all(['Anand', 'Aman', 'Divya'].map(register));
  const ws = new WebSocket(base.replace('http:', 'ws:') + '/ws?matchId=demo&since=0&events=1');
  ws.on('message', (b) => events.push(JSON.parse(b)));
  await once(ws, 'open');
});
after(async () => {
  stop?.();
  server?.close();
  await sim?.stop();
  await close?.();
});
test('edge runs and adjacent buckets use 10, 3 and 0 points', () => {
  for (const [runs, expected] of [
    [0, [10, 3, 0]],
    [5, [10, 3, 0]],
    [6, [3, 10, 3]],
    [10, [3, 10, 3]],
    [11, [0, 3, 10]],
    [29, [0, 3, 10]],
  ]) {
    assert.deepEqual(
      ['0-5', '6-10', '11+'].map((bucket) => pointsFor(bucket, runs)),
      expected
    );
  }
});
test('prediction routes require login, validate input and reject future or duplicate picks', async () => {
  assert.equal((await pick(null, 1)).status, 401);
  assert.equal((await pick(fan, 1, '5-6')).status, 400);
  assert.equal((await pick(fan, 3)).status, 409);
  const burst = await Promise.all([pick(fan, 1), pick(fan, 1)]);
  assert.deepEqual(burst.map((r) => r.status).sort(), [201, 409]);
  assert.equal((await pick(second, 1, '6-10')).status, 201);
  assert.equal((await pick(third, 1, '11+')).status, 201);
});
test('first wide locks the over, extras count, scoreboard is live and retries never double-score', async () => {
  await play('WD');
  assert.equal(sim.snapshot().nextPrediction.over, 2);
  assert.equal((await pick(fan, 1)).status, 409);
  assert.equal((await pick(fan, 2, '6-10')).status, 201);
  for (const x of ['0', '0', '0', '0', '0']) await play(x);
  assert.deepEqual((await route('leaderboard')).data.leaderboard, []);
  await play('3');
  const board = (await eventOf('leaderboard')).leaderboard;
  assert.deepEqual(
    board.map((p) => p.points),
    [10, 3, 0]
  );
  await sim.scorer.reconcile();
  assert.deepEqual((await route('leaderboard')).data.leaderboard, board);
  const own = (await route('predictions', undefined, fan)).data.predictions;
  assert.equal(own[1].actualRuns, 4);
  assert.equal(own[0].status, 'pending');
  assert.equal(own.length, 2);
});
test('no-ball locks the next window and restart reconciles a missing score', async () => {
  await play('NB');
  assert.equal((await pick(third, 2)).status, 409);
  for (const x of ['1', '1', '1', '1', '1', '1']) await play(x);
  await sim.scorer.flush();
  await Prediction.updateOne({ over: 2 }, { $set: { status: 'pending', points: null } });
  const resumed = await createSimulator();
  assert.equal((await Prediction.findOne({ over: 2 })).points, 10);
  assert.equal((await route('leaderboard')).data.leaderboard[0].points, 20);
  await resumed.stop();
});
test('short chase scores the final partial over and voids an unplayed over', async () => {
  for (let n = 0; n < 18; n++) await play('0');
  assert.equal((await pick(second, 1, '11+', 2)).status, 201);
  await play('6');
  assert.equal((await pick(second, 2, '11+', 2)).status, 201);
  await play('6');
  assert.equal(sim.snapshot().status, 'complete');
  await sim.scorer.flush();
  const own = (await route('predictions', undefined, second)).data.predictions;
  assert.equal(own[0].status, 'void');
  assert.equal(own[1].points, 10);
  assert.equal((await pick(fan, 1)).status, 201);
  assert.equal((await Prediction.findOne({ roundId: 2 })).over, 1);
});
test('chat uses authentication and validation, and blocks abuse before persistence or broadcast', async () => {
  assert.equal((await send(null, 'Hello')).status, 401);
  assert.equal((await send(fan, '  ')).status, 400);
  assert.equal((await send(fan, 'a'.repeat(281))).status, 400);
  assert.equal((await send(fan, 'you idiot')).status, 422);
  assert.equal(await Chat.countDocuments(), 0);
  assert.equal((await send(fan, 'Excellent fielding!')).status, 201);
  const event = await eventOf('chat');
  assert.equal(event.message.text, 'Excellent fielding!');
  assert.equal(event.message.userId, undefined);
  assert.deepEqual((await route('chat')).data.messages, [event.message]);
});
test('six concurrent messages allow five, independent users and exact 10-second reopening', async () => {
  const burst = await Promise.all(Array.from({ length: 6 }, (_, i) => send(second, 'Run ' + i)));
  assert.deepEqual(burst.map((r) => r.status).sort(), [201, 201, 201, 201, 201, 429]);
  time += 9999;
  assert.equal((await send(second, 'Wait')).status, 429);
  assert.equal((await send(third, 'Nice')).status, 201);
  time++;
  assert.equal((await send(second, 'Go')).status, 201);
});
test('configured moderation tests ALLOW, BLOCK and errors using a mock provider', async () => {
  const env = { CHAT_LLM_MODEL: 'fake', CHAT_LLM_URL: 'https://example.invalid/chat/completions' };
  const mock = (content) =>
    createModerator(env, async () => Response.json({ choices: [{ message: { content } }] }));
  assert.equal(await mock('ALLOW').allow('Great play'), true);
  assert.equal(await mock('BLOCK').allow('Sample message'), false);
  await assert.rejects(mock('UNKNOWN').allow('Sample message'));
  const saved = await Chat.countDocuments();
  moderator.allow = mock('BLOCK').allow;
  assert.equal((await send(fan, 'Sample message')).status, 422);
  moderator.allow = mock('unknown').allow;
  assert.equal((await send(fan, 'Sample message')).status, 503);
  assert.equal(await Chat.countDocuments(), saved);
});
