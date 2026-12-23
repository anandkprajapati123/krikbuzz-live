import {nextPrediction} from './predictionRules.js';
// A short two-innings demo. Each team has 11 fictional players.
export const OVERS = 5;
const teams = [
  {name: 'Delhi Falcons', players: ['A. Dev','K. Iyer','N. Khan','V. Das','S. Roy','T. Gill','R. Garg','Z. Ali','P. Rai','J. Kumar','L. Sen']},
  {name: 'Mumbai Waves', players: ['Y. Jain','R. Shah','B. Patel','M. Rao','D. Bose','A. Noor','I. Bhat','C. Pal','U. Nath','G. Rana','H. Joshi']}
];
function innings(team) {
  return {
    team: teams[team].name, runs: 0, wickets: 0, legalBalls: 0, extras: 0,
    striker: 0, partner: 1, overRuns: 0, freeHit: false,
    players: teams[team].players.map(name => ({name, runs: 0, balls: 0, out: false}))
  };
}
export function initialState(roundId = 1, seq = 0) {
  return {id: 'demo', roundId, seq, firstSeq: seq + 1, innings: 1, status: 'live',
    cards: [innings(0), innings(1)], target: null, result: null};
}
export function scoreboard(state) {
  const cards = state.cards.map(card => {
    const n = card.legalBalls;
    return {...card, overs: Math.floor(n / 6) + '.' + n % 6,
      runRate: n ? Number((6 * card.runs / n).toFixed(2)) : 0};
  });
  const active = cards[state.innings - 1];
  const ballsLeft = OVERS * 6 - active.legalBalls;
  const needed = state.target === null ? null : Math.max(0, state.target - active.runs);
  const requiredRate = needed !== null && ballsLeft && state.status === 'live'
    ? Number((6 * needed / ballsLeft).toFixed(2)) : null;
  return {...state, cards, nextPrediction:nextPrediction(state,OVERS), maxOvers: OVERS, ballsLeft, needed, requiredRate};
}

// No-ball and wide outcomes each award one extra. The only dismissal is bowled.
const outcomes = ['0','0','0','1','1','1','1','2','2','3','4','4','6','W','WD','NB'];
export function randomOutcome(state) {
  const choice = outcomes[Math.floor(Math.random() * outcomes.length)];
  const freeHit = state.status === 'live' && state.cards[state.innings - 1].freeHit;
  return choice === 'W' && freeHit ? '0' : choice;
}
function swap(card) {
  [card.striker, card.partner] = [card.partner, card.striker];
}

// Pure transition. Only commit this new state after its delivery is saved.
export function deliver(previous, outcome, timestamp = new Date()) {
  if (!outcomes.includes(outcome)) throw new Error('Invalid delivery');
  const state = previous.status === 'complete'
    ? initialState(previous.roundId + 1, previous.seq)
    : structuredClone(previous);
  const card = state.cards[state.innings - 1];
  const batter = card.players[card.striker];
  const isLegal = !['WD','NB'].includes(outcome);
  const isWicket = outcome === 'W';
  if (card.freeHit && isWicket) throw new Error('Cannot be bowled on a free hit');
  const extras = isLegal ? 0 : 1;
  const runs = isWicket ? 0 : extras || Number(outcome);
  const over = Math.floor(card.legalBalls / 6) + 1;
  const ball = {type: 'ball', matchId: state.id, seq: ++state.seq,
    roundId: state.roundId, innings: state.innings, over, ball: card.legalBalls % 6 + 1,
    batter: batter.name, bowler: teams[2 - state.innings].players[11 - over],
    outcome, runs, extras, isLegal, isWicket, timestamp};

  card.runs += runs;
  card.overRuns += runs;
  card.extras += extras;
  if (outcome === 'NB') card.freeHit = true;
  if (isLegal) {
    card.freeHit = false;
    card.legalBalls++;
    batter.balls++;
    batter.runs += runs;
    if (isWicket) {
      batter.out = true;
      card.wickets++;
      if (card.wickets < 10) card.striker = card.wickets + 1;
    } else if (runs % 2 === 1) swap(card);
    if (card.legalBalls % 6 === 0) {
      swap(card);
      card.overRuns = 0;
    }
  }

  const chased = state.target !== null && card.runs >= state.target;
  if (chased || card.wickets === 10 || card.legalBalls === OVERS * 6) {
    if (state.innings === 1) {
      state.target = card.runs + 1;
      state.innings = 2;
    } else {
      state.status = 'complete';
      state.result = chased ? card.team + ' win by ' + (10 - card.wickets) + ' wickets'
        : card.runs === state.target - 1 ? 'Tie'
        : state.cards[0].team + ' win by ' + (state.target - 1 - card.runs) + ' runs';
    }
  }
  return {state, ball};
}
