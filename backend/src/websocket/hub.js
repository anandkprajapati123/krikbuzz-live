import { WebSocketServer, WebSocket } from 'ws';
import { Ball } from '../models/index.js';

function history(since, through) {
  return Ball.find({ matchId: 'demo', seq: { $gt: since, $lte: through } })
    .select('-_id')
    .sort({ seq: 1 })
    .lean()
    .cursor({ batchSize: 128 });
}

// Every fan gets a private replay boundary. The live path serializes each ball just once.
export function attachHub(server, simulator, readHistory = history) {
  const hub = new WebSocketServer({ noServer: true, maxPayload: 1024, perMessageDeflate: false });
  const peers = new Set();

  function issue(peer, seq, json) {
    const { ws } = peer;
    if (ws.readyState !== WebSocket.OPEN || seq <= peer.sent) return;
    if (seq !== peer.sent + 1 || ws.bufferedAmount > 1024 * 1024) {
      ws.close(1013, 'Resume from last received sequence');
      return;
    }
    ws.send(json);
    peer.sent = seq;
  }

  const unsubscribe = simulator.subscribe((ball) => {
    const json = JSON.stringify(ball);
    for (const peer of peers) {
      if (peer.queue) {
        if (peer.queue.length >= 512) peer.ws.close(1013, 'Resume replay');
        else peer.queue.push({ seq: ball.seq, json });
      } else issue(peer, ball.seq, json);
    }
  });

  // Opt in to community events. Default clients see only ordered ball messages.
  function fanEvent(event) {
    const json = JSON.stringify(event);
    for (const peer of peers) {
      if (!peer.community || peer.ws.readyState !== WebSocket.OPEN) continue;
      if (event.type === 'commentary' && peer.queue && event.seq > peer.sent) {
        if (peer.updates.length < 512) peer.updates.push(json);
        continue;
      }
      if (peer.ws.bufferedAmount > 1024 * 1024) peer.ws.close(1013, 'Reconnect');
      else peer.ws.send(json);
    }
  }
  simulator.events.on('message', fanEvent);

  async function connect(ws, since, community) {
    const peer = { ws, community, sent: since, queue: [], updates: [], alive: true };
    peers.add(peer);
    ws.on('close', () => peers.delete(peer));
    ws.on('error', () => ws.terminate());
    ws.on('pong', () => {
      peer.alive = true;
    });
    // Register BEFORE the database read. No delivery can fall between replay and live mode.
    const through = simulator.snapshot().seq;
    if (since > through) return ws.close(1008, 'Sequence ahead of match');
    if (since < through) {
      for await (const row of readHistory(since, through)) {
        if (ws.readyState !== WebSocket.OPEN) return;
        issue(peer, row.seq, JSON.stringify({ type: 'ball', ...row }));
        if (ws.bufferedAmount > 256 * 1024) {
          while (ws.readyState === WebSocket.OPEN && ws.bufferedAmount > 65536) {
            await new Promise((resolve) => setTimeout(resolve, 10));
          }
        }
      }
    }
    if (peer.sent !== through) return ws.close(1011, 'Incomplete replay');
    // Synchronous drain and switch ensure that live frames never overtake replay.
    for (const message of peer.queue) issue(peer, message.seq, message.json);
    peer.queue = null;
    if (ws.readyState === WebSocket.OPEN) for (const update of peer.updates) ws.send(update);
    peer.updates.length = 0;
  }

  function upgrade(req, socket, head) {
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      return socket.destroy();
    }
    const q = url.searchParams;
    const value = q.get('since') ?? '0';
    if (
      url.pathname !== '/ws' ||
      q.getAll('matchId').length !== 1 ||
      q.get('matchId') !== 'demo' ||
      q.getAll('since').length > 1 ||
      !/^\d+$/.test(value) ||
      !Number.isSafeInteger(Number(value))
    ) {
      socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      return;
    }
    hub.handleUpgrade(req, socket, head, (ws) => {
      connect(ws, Number(value), q.get('events') === '1').catch(() =>
        ws.close(1011, 'Could not load history')
      );
    });
  }
  server.on('upgrade', upgrade);
  const timer = setInterval(() => {
    for (const peer of peers) {
      if (!peer.alive) peer.ws.terminate();
      else if (peer.ws.readyState === WebSocket.OPEN) {
        peer.alive = false;
        peer.ws.ping();
      }
    }
  }, 20000);
  timer.unref();

  return function stop() {
    unsubscribe();
    simulator.events.off('message', fanEvent);
    clearInterval(timer);
    server.off('upgrade', upgrade);
    for (const { ws } of peers) ws.terminate();
    hub.close();
  };
}
