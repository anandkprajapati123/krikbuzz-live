import { saveScore, savedScore } from './offline.js';
import { useEffect, useRef, useState } from 'react';
import { initialState, deliver, scoreboard } from '../../backend/src/services/scoreEngine.js';

export async function api(route, { body, userId, signal } = {}) {
  const response = await fetch('/api/' + route, {
    method: body ? 'POST' : 'GET',
    signal,
    headers: {
      'Content-Type': 'application/json',
      'X-Krikbuzz-Client': 'web',
      ...(userId && { 'X-Krikbuzz-User': userId }),
    },
    body: JSON.stringify(body),
  });
  if (response.status === 401 && userId)
    window.dispatchEvent(new Event('krikbuzz-session-changed'));
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || 'Please try again.');
  return data;
}

export function useMatch(onCommunity) {
  const handle = useRef(onCommunity);
  handle.current = onCommunity;
  const [match, setMatch] = useState(() => (navigator.onLine ? null : savedScore()));
  const [connection, setConnection] = useState(navigator.onLine ? 'Connecting' : 'Offline');
  const tryNow = useRef(null);

  useEffect(() => {
    let stopped = false,
      connecting = false,
      retry,
      socket,
      watch,
      failures = 0;
    const controller = new AbortController();
    let savedSeq;
    let state,
      balls = [];
    function publish() {
      const current = { ...scoreboard(state), balls };
      setMatch(current);
      if (current.seq !== savedSeq && saveScore(current)) savedSeq = current.seq;
    }
    function apply(ball) {
      if (ball.seq <= state.seq) return;
      if (ball.seq !== state.seq + 1) throw new Error('Missing sequence');
      const next = deliver(state, ball.outcome, ball.timestamp);
      if (ball.roundId !== next.state.roundId) throw new Error('Round mismatch');
      balls = state.roundId === ball.roundId ? [...balls, ball] : [ball];
      state = next.state;
    }
    function schedule() {
      if (stopped) return;
      clearTimeout(watch);
      clearTimeout(retry);
      setConnection(navigator.onLine ? 'Reconnecting' : 'Offline');
      if (!state) setMatch((previous) => previous ?? savedScore());
      if (!navigator.onLine) return;
      retry = setTimeout(connect, Math.min(500 * 2 ** failures++, 8000) + Math.random() * 200);
    }
    async function connect() {
      if (stopped || connecting || (socket && socket.readyState !== WebSocket.CLOSED)) return;
      connecting = true;
      try {
        // Only bootstrap the current round. Ordinary reconnects retain state and cursor.
        if (!state) {
          const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]);
          const current = (await api('matches', { signal })).matches[0];
          const since = current.firstSeq - 1;
          const history = await api('matches/demo/balls?since=' + since, { signal });
          if (stopped) return;
          state = initialState(current.roundId, since);
          for (const ball of history.balls) apply(ball);
          publish();
        }
        const url = new URL('/ws', location.href);
        url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
        url.searchParams.set('matchId', 'demo');
        url.searchParams.set('since', state.seq);
        url.searchParams.set('events', '1');
        const ws = new WebSocket(url);
        socket = ws;
        function resetWatch() {
          clearTimeout(watch);
          watch = setTimeout(() => ws.close(), 10000);
        }
        resetWatch();
        ws.onopen = () => {
          if (stopped) return;
          resetWatch();
          setConnection('Live');
          handle.current?.({ type: 'connected' });
        };
        ws.onmessage = (event) => {
          if (stopped || socket !== ws) return;
          try {
            const ball = JSON.parse(event.data);
            if (ball.type === 'commentary') {
              const { seq, commentary, commentarySource } = ball;
              balls = balls.map((row) =>
                row.seq === seq ? { ...row, commentary, commentarySource } : row
              );
              publish();
              return;
            }
            if (ball.type !== 'ball') {
              handle.current?.(ball);
              return;
            }
            apply(ball);
            publish();
            failures = 0;
            resetWatch();
          } catch {
            ws.close();
          }
        };
        ws.onclose = (event) => {
          if (event.code === 1008) state = null;
          schedule();
        };
      } catch {
        state = null;
        schedule();
      } finally {
        connecting = false;
      }
    }
    function offline() {
      if (!state) setMatch((previous) => previous ?? savedScore());
      clearTimeout(retry);
      setConnection('Offline');
      socket?.close();
    }
    function online() {
      if (!socket || socket.readyState === WebSocket.CLOSED) {
        clearTimeout(retry);
        connect();
      }
    }
    tryNow.current = online;
    window.addEventListener('offline', offline);
    window.addEventListener('online', online);
    if (navigator.onLine) connect();
    return () => {
      stopped = true;
      controller.abort();
      clearTimeout(retry);
      clearTimeout(watch);
      socket?.close();
      window.removeEventListener('offline', offline);
      window.removeEventListener('online', online);
    };
  }, []);
  return { match, connection, retry: () => tryNow.current?.() };
}
