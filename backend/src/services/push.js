import webpush from 'web-push';
import { WicketAlert } from '../models/index.js';

export function pushConfig(env) {
  const subject = env.VAPID_SUBJECT?.trim();
  const publicKey = env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = env.VAPID_PRIVATE_KEY?.trim();
  if (!subject || !publicKey || !privateKey) return null;
  try {
    webpush.setVapidDetails(subject, publicKey, privateKey);
    return { subject, publicKey, privateKey };
  } catch {
    return null;
  }
}

// A browser-provided endpoint must never turn into a general-purpose HTTP destination.
function validEndpoint(value) {
  if (typeof value !== 'string' || value.length > 2048 || !value.startsWith('https://'))
    return false;
  try {
    const u = new URL(value);
    if (u.href !== value || u.username || u.password || u.port || u.hash || u.pathname === '/')
      return false;
    return (
      ['fcm.googleapis.com', 'updates.push.services.mozilla.com', 'web.push.apple.com'].includes(
        u.hostname
      ) || /^[a-z0-9-]+\.notify\.windows\.com$/.test(u.hostname)
    );
  } catch {
    return false;
  }
}
export function validSubscription(s) {
  const { auth, p256dh } = s?.keys ?? {};
  return (
    validEndpoint(s?.endpoint) &&
    typeof auth === 'string' &&
    typeof p256dh === 'string' &&
    /^[A-Za-z0-9_-]{22}$/.test(auth) &&
    /^[A-Za-z0-9_-]{87}$/.test(p256dh) &&
    Buffer.from(p256dh, 'base64url')[0] === 4
  );
}

export function mountAlerts(app, sim, requireUser, config, send = webpush.sendNotification) {
  const route = '/api/matches/:id/alerts';
  app.get(route, (_req, res) => res.json({ publicKey: config?.publicKey ?? null }));
  app.post(route, requireUser, async (req, res) => {
    if (!config) return res.status(503).json({ error: 'The server has no push configuration.' });
    const { action, subscription } = req.body ?? {};
    const userId = req.user._id;
    if (!validEndpoint(subscription?.endpoint))
      return res.status(400).json({ error: 'Unsupported notification service.' });
    const endpoint = subscription.endpoint;
    if (action === 'status')
      return res.json({ active: Boolean(await WicketAlert.exists({ userId, endpoint })) });
    if (action === 'disable') {
      await WicketAlert.deleteOne({ userId, endpoint });
      return res.json({ active: false });
    }
    if (action !== 'enable' || !validSubscription(subscription))
      return res.status(400).json({ error: 'Invalid push subscription.' });
    const { auth, p256dh } = subscription.keys;
    try {
      await WicketAlert.updateOne(
        { userId },
        { $set: { endpoint, keys: { auth, p256dh } } },
        { upsert: true }
      );
    } catch (e) {
      if (e.code === 11000)
        return res
          .status(409)
          .json({ error: 'This browser already has alerts on another account.' });
      throw e;
    }
    res.json({ active: true });
  });

  async function notify(entry, payload) {
    if (!validSubscription(entry)) return;
    try {
      const { endpoint, keys } = entry;
      await send({ endpoint, keys }, payload, { vapidDetails: config, TTL: 45, timeout: 4500 });
    } catch (error) {
      if ([404, 410].includes(error.statusCode)) {
        await WicketAlert.deleteOne({ _id: entry._id, endpoint: entry.endpoint });
      } else console.warn('Wicket alert could not be delivered.');
    }
  }

  async function broadcast(ball) {
    const payload = JSON.stringify({
      type: 'wicket',
      seq: ball.seq,
      time: Date.parse(ball.timestamp),
      body:
        ball.bowler + ' bowls ' + ball.batter + ' · Round ' + ball.roundId + ' · Over ' + ball.over,
    });
    let batch = [];
    for await (const entry of WicketAlert.find().lean().cursor()) {
      batch.push(notify(entry, payload));
      if (batch.length >= 8) {
        await Promise.all(batch);
        batch = [];
      }
    }
    await Promise.all(batch);
  }
  // One background queue, bounded to prevent old wickets from piling up.
  let jobs = Promise.resolve(),
    queueSize = 0;
  if (config)
    sim.subscribe((ball) => {
      if (!ball.isWicket || queueSize >= 4) return;
      queueSize++;
      jobs = jobs
        .then(() => broadcast(ball))
        .catch(() => console.warn('Wicket alerts unavailable.'))
        .finally(() => queueSize--);
    });
  return { flush: () => jobs };
}
