import { User, Prediction, Chat } from './models/index.js';
import { buckets } from './services/predictionRules.js';
import { closed, standings } from './services/predictions.js';
import { createModerator } from './services/moderation.js';

function publicMessage(message) {
  return {
    id: String(message._id),
    name: message.name,
    text: message.text,
    createdAt: message.createdAt,
  };
}

async function reserveChatSlot(userId, now) {
  // One atomic document update, shared across tabs and retained across restarts.
  const recent = {
    $filter: {
      input: { $ifNull: ['$chatTimes', []] },
      as: 't',
      cond: { $gt: ['$$t', now - 10000] },
    },
  };
  const result = await User.updateOne(
    { _id: userId, $expr: { $lt: [{ $size: recent }, 5] } },
    { $push: { chatTimes: { $each: [now], $sort: 1, $slice: -5 } } }
  );
  return result.matchedCount === 1;
}

export function mountCommunity(
  app,
  sim,
  requireUser,
  { moderator = createModerator(), clock = Date.now } = {}
) {
  const base = '/api/matches/:id';
  app.post(base + '/predictions', requireUser, async (req, res) => {
    const { innings, over, bucket, roundId } = req.body ?? {};
    if (
      ![1, 2].includes(innings) ||
      !Number.isInteger(over) ||
      over < 1 ||
      over > sim.snapshot().maxOvers ||
      !buckets.includes(bucket)
    ) {
      return res.status(400).json({ error: 'Choose a valid innings, over and runs bucket.' });
    }
    const target = (await sim.readyForPick()).nextPrediction;
    if (
      target.innings !== innings ||
      target.over !== over ||
      (roundId !== undefined && roundId !== target.roundId)
    ) {
      return res
        .status(409)
        .json({
          error: 'That prediction window has closed. Choose the next over.',
          nextPrediction: target,
        });
    }
    try {
      const prediction = await Prediction.create({
        matchId: req.params.id,
        ...target,
        bucket,
        userId: req.user._id,
        name: req.user.name,
      });
      if (closed(target, sim.snapshot())) await sim.scorer.reconcile();
      res.status(201).json({ prediction });
    } catch (error) {
      if (error.code === 11000)
        return res.status(409).json({ error: 'You already predicted this over.' });
      throw error;
    }
  });
  app.get(base + '/predictions', requireUser, async (req, res) => {
    await sim.scorer.flush();
    const predictions = await Prediction.find({ matchId: req.params.id, userId: req.user._id })
      .sort({ _id: -1 })
      .limit(15)
      .lean();
    res.json({ predictions, nextPrediction: sim.snapshot().nextPrediction });
  });
  app.get(base + '/leaderboard', async (req, res) => {
    await sim.scorer.flush();
    res.json({ leaderboard: await standings(req.params.id) });
  });
  app.get(base + '/chat', async (req, res) => {
    const recent = await Chat.find({ matchId: req.params.id }).sort({ _id: -1 }).limit(50).lean();
    res.json({ messages: recent.reverse().map(publicMessage), moderation: moderator.mode });
  });
  app.post(base + '/chat', requireUser, async (req, res) => {
    const text = typeof req.body?.text === 'string' ? req.body.text.trim() : '';
    if (!text || text.length > 280)
      return res.status(400).json({ error: 'Enter 1 to 280 characters.' });
    if (!(await reserveChatSlot(req.user._id, clock()))) {
      return res.status(429).json({ error: 'Five messages in 10 seconds. Please wait a moment.' });
    }
    let allowed;
    try {
      allowed = await moderator.allow(text);
    } catch {
      return res.status(503).json({ error: 'Moderation is unavailable. Message not posted.' });
    }
    if (!allowed)
      return res.status(422).json({ error: 'Please keep the conversation respectful.' });
    const saved = await Chat.create({
      matchId: req.params.id,
      userId: req.user._id,
      name: req.user.name,
      text,
    });
    const message = publicMessage(saved);
    sim.events.emit('message', { type: 'chat', matchId: req.params.id, message });
    res.status(201).json({ message });
  });
}
