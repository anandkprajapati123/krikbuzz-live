import { initialState, deliver, scoreboard } from '../../backend/src/services/scoreEngine.js';

export const scoreKey = 'krikbuzz.score.demo.v1';

// Only keep public scoring inputs. Replay them so a stale total can never override live data.
export function saveScore(match, storage) {
  try {
    if (!match.balls.length) return false;
    const target = storage ?? window.localStorage;
    const record = {
      round: match.roundId,
      first: match.firstSeq,
      events: match.balls.map(({ outcome, timestamp }) => [outcome, timestamp]),
    };
    target.setItem(scoreKey, JSON.stringify(record));
    return true;
  } catch {
    return false;
  }
}

export function savedScore(storage) {
  try {
    const { round, first, events } = JSON.parse((storage ?? window.localStorage).getItem(scoreKey));
    if (
      ![first, round].every((n) => Number.isSafeInteger(n) && n > 0) ||
      !Array.isArray(events) ||
      !events.length ||
      events.length > 500
    )
      return null;
    let state = initialState(round, first - 1);
    const balls = [];
    for (const [outcome, timestamp] of events) {
      if (
        typeof timestamp !== 'string' ||
        !Number.isFinite(Date.parse(timestamp)) ||
        state.status === 'complete'
      )
        return null;
      const next = deliver(state, outcome, timestamp);
      balls.push(next.ball);
      state = next.state;
    }
    return { ...scoreboard(state), balls };
  } catch {
    return null;
  }
}

export function registerOffline() {
  if (import.meta.env.PROD && 'serviceWorker' in navigator && window.isSecureContext) {
    navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {
      console.warn('Offline support is unavailable in this browser.');
    });
  }
}
