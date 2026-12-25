import { rateLimit } from 'express-rate-limit';
import { Ball, InningsReview, Prediction } from './models/index.js';
import { createAsker } from './services/ask.js';
import { createWriter } from './services/commentary.js';
import { readRound, candidates, createReviewSelector, replay } from './services/facts.js';

async function history(snapshot) {
  const { roundId, seq, status, id: matchId } = snapshot;
  const latest = status === 'complete' ? roundId : roundId - 1;
  const range = { matchId, roundId: { $gte: Math.max(1, latest - 5), $lte: roundId } };
  const [balls, reviews, leaders] = await Promise.all([
    Ball.find({ ...range, seq: { $lte: seq } })
      .select('-_id -commentary -commentarySource')
      .sort({ roundId: 1, seq: 1 })
      .lean(),
    InningsReview.find(range).lean(),
    Prediction.aggregate([
      { $match: { ...range, status: 'scored' } },
      {
        $group: {
          _id: { round: '$roundId', user: '$userId' },
          name: { $first: '$name' },
          points: { $sum: '$points' },
        },
      },
      { $sort: { points: -1, name: 1, '_id.user': 1 } },
    ]),
  ]);
  const rounds = [];
  let current = null;
  for (let id = roundId; id >= range.roundId.$gte; id--) {
    if (id > latest && snapshot.innings === 1) continue;
    const rows = balls.filter((b) => b.roundId === id);
    if (!rows.length) continue;
    const match = replay(id, rows);
    const innings = match.cards.slice(0, match.result ? 2 : 1).map((card, i) => {
      const review = reviews.find((r) => r.roundId === id && r.innings === i + 1);
      return {
        team: card.team,
        score: card.runs + '/' + card.wickets,
        overs: card.overs,
        source: review?.source ?? 'local',
        highlights: review?.highlights ?? candidates(match, i + 1).slice(0, 3),
      };
    });
    if (!match.result) {
      current = { roundId: id, innings };
      continue;
    }
    const fans = leaders.filter((row) => row._id.round === id);
    const winners = fans
      .filter((row) => row.points === fans[0].points)
      .map(({ name, points }) => ({ name, points }));
    rounds.push({ roundId: id, result: match.result, innings, winners });
  }
  return { current, rounds };
}

export function mountInsights(app, sim, model) {
  const write = createWriter(model);
  const selectReview = createReviewSelector(model);
  const ask = createAsker(model);
  const jobs = new Set();
  function launch(fn) {
    const job = Promise.resolve()
      .then(fn)
      .catch((err) => console.error('Using local match facts:', err.name))
      .finally(() => jobs.delete(job));
    jobs.add(job);
  }
  sim.subscribe((ball) => {
    if (!model.enabled) return;
    const { matchId, roundId, innings, seq } = ball;
    const snap = sim.snapshot();
    // No network or database work on the delivery broadcast path.
    launch(async () => {
      const result = await write(ball);
      if (result.commentarySource !== 'llm') return;
      await Ball.updateOne({ matchId, seq }, { $set: result });
      sim.events.emit('message', { type: 'commentary', matchId, seq, ...result });
    });
    if (snap.innings !== innings || snap.status === 'complete')
      launch(async () => {
        const round = await readRound(roundId, seq);
        const review = await selectReview(round, innings);
        await InningsReview.updateOne(
          { matchId, roundId, innings },
          { $set: review },
          { upsert: true }
        );
        await sim.scorer.flush();
        sim.events.emit('message', { type: 'review', matchId, roundId, innings });
      });
  });
  const limit = rateLimit({
    windowMs: 60000,
    limit: 20,
    standardHeaders: true,
    legacyHeaders: false,
    message: { error: 'Please wait a minute before asking again.' },
  });
  app.post('/api/matches/:id/ask', limit, async (req, res) => {
    const q = typeof req.body?.question === 'string' ? req.body.question.trim() : '';
    if (!q || q.length > 240)
      return res.status(400).json({ error: 'Enter a question of 1 to 240 characters.' });
    const { roundId, seq } = sim.snapshot();
    const { answer, source } = await ask(q, await readRound(roundId, seq));
    res
      .set({
        'X-Answer-Source': source,
        'X-Match-Seq': String(seq),
        'X-Match-Round': String(roundId),
      })
      .json({ answer });
  });
  // Share a replay when fans open History together. A new ball or review invalidates it.
  let cached;
  sim.events.on('message', (event) => {
    if (event.type === 'review' || event.type === 'leaderboard') cached = undefined;
  });
  app.get('/api/matches/:id/history', async (req, res) => {
    const snap = sim.snapshot();
    await sim.scorer.flush();
    if (!cached || snap.seq !== cached.seq) {
      const result = history(snap);
      cached = { seq: snap.seq, result };
      result.catch(() => {
        if (cached?.result === result) cached = undefined;
      });
    }
    res.json({ ...(await cached.result), ai: model.status() });
  });
  return { flush: () => Promise.all([...jobs]) };
}
