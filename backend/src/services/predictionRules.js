// Shared by Node and React. All over numbers in prediction requests are one-based.
export const buckets = ['0-5', '6-10', '11+'];

export function pointsFor(bucket, runs) {
  const correct = runs <= 5 ? 0 : runs <= 10 ? 1 : 2;
  return [10, 3, 0][Math.abs(correct - buckets.indexOf(bucket))];
}

export function nextPrediction(state, maxOvers) {
  const { roundId, innings, cards, status } = state;
  const card = cards[innings - 1];
  // The first wide or no-ball closes the window even though it isn't a legal ball.
  const started = card.legalBalls % 6 !== 0 || card.overRuns > 0;
  const over = Math.floor(card.legalBalls / 6) + 1 + Number(started);
  if (status === 'live' && over <= maxOvers) return { roundId, innings, over };
  if (innings === 1) return { roundId, innings: 2, over: 1 };
  return { roundId: roundId + 1, innings: 1, over: 1 };
}
