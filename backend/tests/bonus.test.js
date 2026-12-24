import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import webpush from 'web-push';
import { connectDatabase } from '../src/database.js';
import { createSimulator } from '../src/services/simulator.js';
import { createModel } from '../src/services/llm.js';
import { createApp } from '../src/app.js';
import { WicketAlert } from '../src/models/index.js';
import { validSubscription, pushConfig } from '../src/services/push.js';
import { initialState, deliver, scoreboard } from '../src/services/scoreEngine.js';
import { savedScore, saveScore, scoreKey } from '../../frontend/src/offline.js';
import { testOrigin } from '../scripts/test-origin.js';

test('offline scorecard replays a full innings, extras and a partial chase from public fields only', () => {
  let state = initialState(3, 210);
  const balls = [];
  for (const outcome of ['NB', 'WD', ...Array(30).fill('1'), '4', 'W']) {
    const next = deliver(state, outcome);
    state = next.state;
    balls.push({ ...next.ball, privateInfo: 'must-not-persist' });
  }
  const match = { ...scoreboard(state), balls, token: 'must-not-persist' };
  const map = new Map();
  const storage = { setItem: (k, v) => map.set(k, v), getItem: (k) => map.get(k) };
  assert.equal(saveScore(match, storage), true);
  assert.ok(!map.get(scoreKey).includes('must-not-persist'));
  const replay = savedScore(storage);
  assert.equal(replay.seq, 244);
  assert.equal(replay.roundId, 3);
  assert.equal(replay.target, 33);
  assert.equal(replay.ballsLeft, 28);
  assert.deepEqual(replay.cards, match.cards);
  assert.equal(replay.balls.at(-1).isWicket, true);
});
test('a missing, invalid or full storage area does not break the feed', () => {
  for (const raw of [null, 'oops', '{}', '{"round":1,"first":2,"events":[["BAD","2026-12-20"]]}']) {
    assert.equal(savedScore({ getItem: () => raw }), null);
  }
  assert.equal(
    saveScore(
      { balls: [{}] },
      {
        setItem: () => {
          throw Error('Quota');
        },
      }
    ),
    false
  );
});
test('test scripts accept local and hosted origins without credentials or paths', () => {
  assert.equal(testOrigin('https://match.example.org/'), 'https://match.example.org');
  assert.equal(testOrigin('http://localhost:5000'), 'http://localhost:5000');
  for (const url of [
    'http://match.example.org',
    'https://match.example.org/admin',
    'https://name:pass@example.org',
  ]) {
    assert.throws(() => testOrigin(url));
  }
});
function subscription() {
  return {
    endpoint: 'https://fcm.googleapis.com/fcm/send/' + randomBytes(18).toString('base64url'),
    keys: {
      auth: randomBytes(16).toString('base64url'),
      p256dh: webpush.generateVAPIDKeys().publicKey,
    },
  };
}
test('push config is opt-in and subscriptions are limited to known HTTPS push providers', () => {
  assert.equal(pushConfig({}), null);
  const valid = subscription();
  assert.equal(validSubscription(valid), true);
  for (const endpoint of [
    'http://fcm.googleapis.com/send',
    'https://not-a-provider.invalid/alert',
    'https://fcm.googleapis.com.example.org/push',
    'https://127.0.0.1/push',
    'https://web.push.apple.com:5555/a',
  ]) {
    assert.equal(validSubscription({ ...valid, endpoint }), false);
  }
  assert.equal(validSubscription({ ...valid, keys: {} }), false);
});
test(
  'only authenticated wicket subscriptions receive payloads, expired subscriptions are removed',
  { timeout: 20000 },
  async (t) => {
    const close = await connectDatabase({ temporary: true });
    const keys = webpush.generateVAPIDKeys();
    const config = pushConfig({
      VAPID_SUBJECT: 'mailto:qa@example.org',
      VAPID_PUBLIC_KEY: keys.publicKey,
      VAPID_PRIVATE_KEY: keys.privateKey,
    });
    assert.ok(config);
    const sent = [];
    let expired = false;
    const sendPush = async (sub, payload, options) => {
      // The real library prepares the request locally. No push service is contacted.
      const details = webpush.generateRequestDetails(sub, payload, options);
      sent.push({
        message: JSON.parse(payload),
        target: details.endpoint,
        bytes: details.body.length,
      });
      if (expired) throw Object.assign(Error('Expired'), { statusCode: 410 });
    };
    let outcome = '1';
    const sim = await createSimulator(() => outcome);
    const app = createApp(sim, randomBytes(32).toString('hex'), {
      model: createModel({}),
      pushConfig: config,
      sendPush,
    });
    const srv = app.listen(0, '127.0.0.1');
    t.after(async () => {
      srv.close();
      await sim.stop();
      await app.locals.alerts.flush();
      await close();
    });
    await once(srv, 'listening');
    const base = 'http://127.0.0.1:' + srv.address().port + '/api/';
    const url = base + 'matches/demo/alerts';
    assert.deepEqual(await (await fetch(url)).json(), { publicKey: keys.publicKey });
    const sub = subscription();
    const call = (action, token, subscription = sub) =>
      fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token && { Authorization: 'Bearer ' + token }),
        },
        body: JSON.stringify({ subscription, action }),
      });
    assert.equal((await call('enable')).status, 401);
    const signup = await fetch(base + 'auth/signup', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test',
        email: 'test@example.org',
        password: randomBytes(12).toString('hex'),
      }),
    });
    const { token } = await signup.json();
    assert.equal((await call('enable', token, {})).status, 400);
    for (const action of ['enable', 'enable', 'status'])
      assert.deepEqual(await (await call(action, token)).json(), { active: true });
    assert.equal(await WicketAlert.countDocuments(), 1);
    await sim.tick();
    await app.locals.alerts.flush();
    assert.equal(sent.length, 0);
    outcome = 'W';
    const ball = await sim.tick();
    await app.locals.alerts.flush();
    assert.equal(sent.length, 1);
    assert.equal(sent[0].target, sub.endpoint);
    assert.equal(sent[0].message.seq, ball.seq);
    assert.ok(sent[0].message.body.includes(ball.batter));
    assert.ok(sent[0].bytes > 0);
    assert.deepEqual(await (await call('disable', token)).json(), { active: false });
    await sim.tick();
    await app.locals.alerts.flush();
    assert.equal(sent.length, 1);
    await call('enable', token);
    expired = true;
    await sim.tick();
    await app.locals.alerts.flush();
    assert.equal(await WicketAlert.countDocuments(), 0);
  }
);
