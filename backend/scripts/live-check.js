import { WebSocket } from 'ws';
import { once } from 'node:events';
import { strict as assert } from 'node:assert';
import { setTimeout as pause } from 'node:timers/promises';
import { testOrigin } from './test-origin.js';
const base = testOrigin();
const endpoint = base.replace(/^http/, 'ws') + '/ws?matchId=demo&since=';
const latest = async () => {
  const r = await fetch(base + '/api/matches', { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw Error('Match API returned HTTP ' + r.status);
  return (await r.json()).matches[0].seq;
};
// Estimate clock offset on a remote host. The fastest round trip gives the tightest bound.
async function estimateOffset() {
  if (!process.argv[2]) return 0;
  let best = Infinity,
    offset = 0;
  for (let i = 0; i < 4; i++) {
    const start = Date.now();
    const response = await fetch(base + '/api/health', { signal: AbortSignal.timeout(12000) });
    const end = Date.now();
    const time = Number(response.headers.get('X-Match-Time'));
    if (!response.ok || !time)
      throw Error('Expected the Day 5 health endpoint at the supplied origin.');
    await response.json();
    if (end - start < best) {
      best = end - start;
      offset = time - (start + end) / 2;
    }
  }
  console.log('Estimated remote latency. Fastest health round trip', best, 'ms.');
  return offset;
}
const offset = await estimateOffset();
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
    events.set(last, now + offset - Date.parse(b.timestamp));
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
    'PASS: 200 deliveries, worst',
    Math.max(...samples),
    'ms. Ordered reconnect replay passed.'
  );
} finally {
  sockets.forEach((ws) => ws.terminate());
}
