import {Ball} from '../models/index.js';
import {initialState, deliver, randomOutcome, scoreboard} from './scoreEngine.js';

async function restore() {
  const latest = await Ball.findOne({matchId: 'demo'}).sort({seq: -1}).lean();
  if (!latest) return initialState();
  const rows = await Ball.find({matchId: 'demo', roundId: latest.roundId}).sort({seq: 1}).lean();
  let state = initialState(latest.roundId, rows[0].seq - 1);
  for (const row of rows) {
    if (row.seq !== state.seq + 1) throw new Error('Gap in stored deliveries');
    state = deliver(state, row.outcome, row.timestamp).state;
  }
  return state;
}

export async function createSimulator() {
  let current = await restore();
  const listeners = new Set();
  let pending;
  let timer;
  async function advance() {
    const next = deliver(current, randomOutcome(current));
    try {
      await Ball.create(next.ball);
    } catch (error) {
      // If acknowledgement was lost, reread before assigning another sequence.
      const previousSeq = current.seq;
      current = await restore();
      if (current.seq > previousSeq) {
        const recovered = await Ball.find({matchId: 'demo', seq: {$gt: previousSeq, $lte: current.seq}})
          .select('-_id').sort({seq: 1}).lean();
        for (const row of recovered) notify({type: 'ball', ...row});
      }
      throw error;
    }
    current = next.state;
    notify(next.ball);
    return next.ball;
  }
  function notify(ball) {
    for (const listener of listeners) listener(ball);
  }
  function tick() {
    // A simultaneous admin click and timer share one in-flight insert.
    if (!pending) pending = advance().finally(() => { pending = undefined; });
    return pending;
  }
  return {
    tick,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    snapshot: () => scoreboard(current),
    start() {
      if (!timer) timer = setInterval(() => tick().catch(error =>
        console.error('Simulator tick failed:', error.name)), 5000);
    },
    async stop() {
      clearInterval(timer);
      timer = undefined;
      await pending;
    }
  };
}
