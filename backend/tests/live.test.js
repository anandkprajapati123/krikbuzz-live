import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { setTimeout as pause } from 'node:timers/promises';
import { WebSocket } from 'ws';
import { connectDatabase } from '../src/database.js';
import { createSimulator } from '../src/services/simulator.js';
import { attachHub } from '../src/websocket/hub.js';
import { Ball } from '../src/models/index.js';

let close, server, sim, stop, url;
before(async () => {
  close = await connectDatabase({ temporary: true });
  sim = await createSimulator();
  server = createServer();
  stop = attachHub(server, sim);
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  url = 'ws://127.0.0.1:' + server.address().port + '/ws?matchId=demo&since=';
});
after(async () => {
  stop?.();
  server?.close();
  await close?.();
});

async function fan(seq) {
  const ws = new WebSocket(url + seq);
  const balls = [];
  ws.on('message', (bytes) => balls.push(JSON.parse(bytes)));
  await once(ws, 'open');
  return { ws, balls };
}
async function until(check) {
  for (let i = 0; i < 200; i++) {
    if (check()) return;
    await pause(10);
  }
  assert.fail('Timed out waiting for WebSocket events.');
}

test('a reconnecting fan gets all missed deliveries exactly once before live delivery', async () => {
  const a = await fan(0);
  await sim.tick();
  await until(() => a.balls.length === 1);
  a.ws.close();
  await once(a.ws, 'close');
  await sim.tick();
  await sim.tick();
  const b = await fan(a.balls[0].seq);
  await sim.tick();
  await until(() => b.balls.length >= 3);
  assert.deepEqual(
    b.balls.map((ball) => ball.seq),
    [2, 3, 4]
  );
  assert.ok(b.balls.every((ball) => ball.type === 'ball' && ball.matchId === 'demo'));
  b.ws.close();
});

test('50 WebSocket clients receive the same 4 consecutive balls within 1 second each', async () => {
  const start = sim.snapshot().seq;
  const fans = await Promise.all(Array.from({ length: 50 }, () => fan(start)));
  for (let n = 1; n <= 4; n++) {
    const t = performance.now();
    await sim.tick();
    await until(() => fans.every((f) => f.balls.length >= n));
    assert.ok(performance.now() - t < 1000);
  }
  for (const { ws, balls } of fans) {
    assert.deepEqual(
      balls.map((b) => b.seq),
      [1, 2, 3, 4].map((i) => i + start)
    );
    ws.close();
  }
});

test('invalid cursors and match IDs fail the upgrade', async () => {
  for (const bad of [url + '-1', url + '3.2', url.replace('demo', 'other') + '0']) {
    await assert.rejects(once(new WebSocket(bad), 'open'), /400/);
  }
});

test('new deliveries during a deliberately paused replay never overtake history', async () => {
  stop();
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  async function* paused(since, through) {
    const rows = await Ball.find({ seq: { $gt: since, $lte: through } })
      .sort({ seq: 1 })
      .lean();
    yield rows[0];
    await gate;
    yield* rows.slice(1);
  }
  stop = attachHub(server, sim, paused);
  const end = sim.snapshot().seq;
  const { ws, balls } = await fan(end - 3);
  await until(() => balls.length === 1);
  await sim.tick();
  await sim.tick();
  await pause(20);
  assert.equal(balls.length, 1);
  release();
  await until(() => balls.length >= 5);
  await sim.tick();
  await until(() => balls.length >= 6);
  assert.deepEqual(
    balls.map((b) => b.seq),
    [-2, -1, 0, 1, 2, 3].map((n) => end + n)
  );
  ws.close();
});
