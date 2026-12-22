import { WebSocket } from 'ws';
import { once } from 'node:events';
import { strict as assert } from 'node:assert';
import { setTimeout as pause } from 'node:timers/promises';
import dotenv from 'dotenv';
dotenv.config({ quiet: true });
const base = 'http://127.0.0.1:' + (process.env.PORT || 5000);
const endpoint = base.replace('http:', 'ws:') + '/ws?matchId=demo&since=';
const latest = async () => (await (await fetch(base + '/api/matches')).json()).matches[0].seq;
const sockets = [];
const errors = [];
async function fan(since) {
  const ws = new WebSocket(endpoint + since, { handshakeTimeout: 5000 });
  sockets.push(ws);
  const events = new Map();
  let last = since;
  ws.on('error', (error) => errors.push(error.message));
  ws.on('message', (bytes) => {
    const now = Date.now();
    const b = JSON.parse(bytes);
    if (b.type !== 'ball') return;
    if (b.seq !== last + 1) errors.push('Out of order at ' + b.seq);
    last = b.seq;
    events.set(last, now - Date.parse(b.timestamp));
  });
  await once(ws, 'open');
  return { ws, events };
}
async function wait(check) {
  for (let i = 0; i < 1000; i++) {
    if (errors.length) throw Error(errors[0]);
    if (check()) return;
    await pause(20);
  }
  throw Error('Timed out. Is the simulator running?');
}

try {
  const since = await latest();
  const fans = await Promise.all(Array.from({ length: 50 }, () => fan(since)));
  const start = await latest();
  console.log('50 clients connected. Measuring the next four live balls.');
  const samples = [];
  for (let i = start + 1; i <= start + 4; i++) {
    await wait(() => fans.every((f) => f.events.has(i)));
    const ms = fans.map((f) => f.events.get(i));
    samples.push(...ms);
    console.log('seq', i, '50/50, slowest', Math.max(...ms), 'ms');
  }
  assert.ok(Math.max(...samples) < 1000, 'Delivery latency exceeded 1 second.');
  fans[0].ws.close();
  await once(fans[0].ws, 'close');
  await wait(() => fans[1].events.has(start + 6));
  const resumed = await fan(start + 4);
  await wait(() => resumed.events.has(start + 7));
  assert.deepEqual([...resumed.events.keys()].slice(0, 3), [start + 5, start + 6, start + 7]);
  assert.deepEqual(errors, []);
  console.log(
    'PASS: 200 local deliveries, worst',
    Math.max(...samples),
    'ms. Ordered reconnect replay passed.'
  );
} finally {
  sockets.forEach((ws) => ws.terminate());
}
