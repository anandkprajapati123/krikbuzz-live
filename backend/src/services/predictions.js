import { Ball, Prediction } from '../models/index.js';
import { buckets, pointsFor } from './predictionRules.js';

export async function standings(matchId) {
  const rows = await Prediction.aggregate([
    { $match: { matchId, status: 'scored' } },
    {
      $group: {
        _id: '$userId',
        name: { $first: '$name' },
        points: { $sum: '$points' },
        correct: { $sum: { $cond: [{ $eq: ['$points', 10] }, 1, 0] } },
        played: { $sum: 1 },
      },
    },
    { $sort: { points: -1, correct: -1, name: 1, _id: 1 } },
    { $limit: 50 },
  ]);
  return rows.map(({ _id, ...row }, i) => ({ ...row, rank: i + 1, userId: String(_id) }));
}

export function closed(slot, state) {
  if (slot.roundId !== state.roundId) return slot.roundId < state.roundId;
  if (state.status === 'complete') return true;
  if (slot.innings !== state.innings) return slot.innings < state.innings;
  return slot.over <= Math.floor(state.cards[state.innings - 1].legalBalls / 6);
}

// Reconcile after a completed over, innings change or restart. Points live on each
// prediction, so replaying a job cannot increment anyone's total twice.
async function settle(state, publish, retryPublish) {
  const matchId = state.id;
  const pending = await Prediction.aggregate([
    { $match: { matchId, status: 'pending', roundId: { $lte: state.roundId } } },
    { $group: { _id: { roundId: '$roundId', innings: '$innings', over: '$over' } } },
  ]);
  let changed = false;
  for (const { _id: slot } of pending) {
    if (!closed(slot, state)) continue;
    const deliveries = await Ball.find({ matchId, ...slot, seq: { $lte: state.seq } })
      .select('runs')
      .lean();
    const actualRuns = deliveries.reduce((sum, b) => sum + b.runs, 0);
    const operations = buckets.map((bucket) => ({
      updateMany: {
        filter: { matchId, ...slot, status: 'pending', bucket },
        update: {
          $set: deliveries.length
            ? { status: 'scored', actualRuns, points: pointsFor(bucket, actualRuns) }
            : { status: 'void', actualRuns: null, points: null },
        },
      },
    }));
    const result = await Prediction.bulkWrite(operations);
    if (result.modifiedCount) changed = true;
  }
  if (changed || retryPublish) publish({ type: 'leaderboard', matchId, leaderboard: await standings(matchId) });
}

export function createScorer(snapshot, publish) {
  let pending = Promise.resolve();
  let failed = false;
  function reconcile() {
    pending = pending
      .then(async () => {
        await settle(snapshot(), publish, failed);
        failed = false;
      })
      .catch((error) => {
        failed = true;
        console.error('Prediction settlement will retry:', error.name);
      });
    return pending;
  }
  return {
    reconcile,
    onBall(ball) {
      const current = snapshot();
      if (
        failed ||
        (ball.isLegal && ball.ball === 6) ||
        ball.innings !== current.innings ||
        current.status === 'complete'
      )
        reconcile();
    },
    flush: () => pending,
  };
}
