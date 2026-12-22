import test from 'node:test';
import assert from 'node:assert/strict';
import {initialState, deliver, scoreboard, OVERS} from '../src/services/scoreEngine.js';
function play(outcomes, state = initialState()) {
  return outcomes.reduce((prev, event) => deliver(prev, event).state, state);
}
const repeat = (n, outcome) => Array(n).fill(outcome);

test('wide and no-ball add extras and seq without consuming a legal ball', () => {
  const s = play(['WD','NB','WD']);
  assert.equal(s.seq, 3);
  assert.equal(s.cards[0].runs, 3);
  assert.equal(s.cards[0].extras, 3);
  assert.equal(s.cards[0].legalBalls, 0);
  assert.equal(s.cards[0].players[0].runs, 0);
  assert.equal(scoreboard(s).cards[0].runRate, 0);
  assert.throws(() => deliver(s, 'W'), /free hit/);
  assert.equal(deliver(s, '2').state.cards[0].freeHit, false);
});
test('correct strike, wicket, bowler and run rate at over boundary', () => {
  const s = play(['1','4','0','W','2','WD','0']);
  const c = scoreboard(s).cards[0];
  assert.equal(c.overs, '1.0');
  assert.equal(c.wickets, 1);
  assert.equal(c.runs, 8);
  assert.equal(c.runRate, 8);
  assert.equal(c.players[1].out, true);
  assert.equal(c.players[2].runs, 2);
  assert.equal(c.striker, 0);
  const next = deliver(s, '2');
  assert.equal(next.ball.over, 2);
  assert.equal(next.ball.ball, 1);
  assert.equal(scoreboard(next.state).cards[0].runRate, 8.57);
  assert.equal(s.seq, 7);
});
test('all out sets target, successful chase via extra loops with monotonic seq', () => {
  const s = play(repeat(10, 'W'));
  assert.equal(s.innings, 2);
  assert.equal(s.target, 1);
  const win = deliver(s, 'WD').state;
  assert.match(win.result, /10 wickets/);
  const restart = deliver(win, '4');
  assert.equal(restart.ball.roundId, 2);
  assert.equal(restart.ball.seq, 12);
  assert.equal(restart.state.cards[0].runs, 4);
  assert.equal(restart.state.target, null);
});
test('two full innings can tie or finish with a defended target', () => {
  const zeros = repeat(OVERS * 6, '0');
  assert.equal(play([...zeros, ...zeros]).result, 'Tie');
  assert.match(play(['4', ...zeros.slice(1), ...zeros]).result, /4 runs/);
});
test('10,000 generated transitions preserve scoring invariants', () => {
  let s = initialState();
  let seed = 42;
  for (let i = 1; i <= 10000; i++) {
    seed = (seed * 16807) % 2147483647;
    const free = s.status === 'live' && s.cards[s.innings - 1].freeHit;
    const choice = ['0','1','2','3','4','6','WD','NB', free ? '0' : 'W'][seed % 9];
    s = deliver(s, choice).state;
    assert.equal(s.seq, i);
    for (const c of s.cards) {
      assert.equal(c.runs, c.extras + c.players.reduce((n, p) => n + p.runs, 0));
      assert.equal(c.legalBalls, c.players.reduce((n, p) => n + p.balls, 0));
      assert.equal(c.wickets, c.players.filter(p => p.out).length);
      assert.ok(c.legalBalls <= OVERS * 6 && c.wickets <= 10);
    }
  }
});
