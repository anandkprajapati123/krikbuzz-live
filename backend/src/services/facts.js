import { Ball } from '../models/index.js';
import { initialState, deliver, scoreboard } from './scoreEngine.js';

export const countText = (n, label, plural = label + 's') => n + ' ' + (n === 1 ? label : plural);

export function replay(roundId, balls) {
  let state = initialState(roundId, (balls[0]?.seq ?? 1) - 1);
  for (const ball of balls) {
    if (ball.seq !== state.seq + 1 || ball.roundId !== roundId || state.status === 'complete')
      throw Error('History gap');
    state = deliver(state, ball.outcome, ball.timestamp).state;
  }
  return { ...scoreboard(state), balls };
}
export async function readRound(roundId, seq) {
  const balls = await Ball.find({ matchId: 'demo', roundId, seq: { $lte: seq } })
    .sort({ seq: 1 })
    .lean();
  return replay(roundId, balls);
}

export function bestBatters(cards) {
  const players = cards.flatMap((c) => c.players).filter((p) => p.balls > 0);
  const max = Math.max(...players.map((p) => p.runs));
  if (!players.length) return null;
  const top = players.filter((p) => p.runs === max);
  return (
    (top.length > 1 ? 'Joint top scorers: ' : 'Top scorer: ') +
    top.map((p) => p.name).join(', ') +
    ' with ' +
    max +
    (max === 1 ? ' run' : ' runs') +
    (top.length > 1 ? ' each.' : '.')
  );
}

function factSlots(match, innings) {
  const c = match.cards[innings - 1];
  const deliveries = match.balls.filter((b) => b.innings === innings);
  const overs = new Map();
  for (const ball of deliveries) overs.set(ball.over, (overs.get(ball.over) || 0) + ball.runs);
  const peak = [...overs].sort((a, b) => b[1] - a[1])[0];
  const big = deliveries.filter((b) => b.runs >= 4);
  const wicket = deliveries.find((b) => b.isWicket);
  const lines = [
    c.team + ' finished on ' + c.runs + '/' + c.wickets + ' in ' + c.overs + ' overs.',
    bestBatters([c]),
    peak && 'Over ' + peak[0] + ' brought ' + countText(peak[1], 'run') + ' including extras.',
    countText(big.length, 'boundary', 'boundaries') +
      ' contributed ' +
      big.reduce((sum, b) => sum + b.runs, 0) +
      ' runs.',
    wicket && wicket.bowler + ' took the first wicket, bowling ' + wicket.batter + '.',
    countText(c.extras, 'extra') + ' in the innings.',
    (innings === 2 && match.result) || null,
  ];
  return lines;
}
export function candidates(match, innings) {
  return factSlots(match, innings).filter(Boolean);
}

// A running demo finishes hundreds of innings a day. Reuse only the model's
// choice of fact categories when those categories exist in the next innings.
export function createReviewSelector(model) {
  const templates = new Map();
  let retryAfter = 0;
  return async function select(match, innings) {
    const slots = factSlots(match, innings);
    const lines = slots.filter(Boolean);
    const shape = innings + ':' + slots.map((line) => (line ? '1' : '0')).join('');
    const indices = templates.get(shape);
    if (indices) {
      return { source: 'llm-template', highlights: indices.map((i) => lines[i]) };
    }
    if (Date.now() < retryAfter) return { source: 'local', highlights: lines.slice(0, 3) };
    const review = await selectHighlights(model, lines);
    if (review.source === 'llm') {
      templates.set(
        shape,
        review.highlights.map((line) => lines.indexOf(line))
      );
    } else {
      // Avoid spending the chat budget on repeated invalid background replies.
      retryAfter = Date.now() + 30 * 60 * 1000;
    }
    return review;
  };
}
export async function selectHighlights(model, lines) {
  if (model.enabled) {
    try {
      const raw = await model.complete(
        'You are a cricket editor. Choose the three most important highlights from the numbered facts. Return only three different item numbers, comma separated. Example: 1,2,3',
        lines.map((line, i) => i + 1 + '. ' + line).join('\n'),
        32
      );
      const values = raw
        .replace(/^\[|\]$/g, '')
        .trim()
        .split(/\s*,\s*/);
      if (
        values.length === 3 &&
        new Set(values).size === 3 &&
        values.every((n) => /^[1-9]$/.test(n) && Number(n) <= lines.length)
      )
        return { source: 'llm', highlights: values.map((n) => lines[Number(n) - 1]) };
    } catch {
      /* ground the fallback in exactly the same facts */
    }
  }
  return { source: 'local', highlights: lines.slice(0, 3) };
}
