import {mountAlerts, pushConfig} from './services/push.js';
import {mountInsights} from './insights.js';
import {createModel} from './services/llm.js';
import {createModerator} from './services/moderation.js';
import {mountCommunity} from './community.js';
import express from 'express';
import {fileURLToPath} from 'node:url';
import {auth} from './auth.js';
import {Ball} from './models/index.js';

export function createApp(simulator, secret, options) {
  if (!secret || secret.length < 32) throw new Error('Run npm run setup or set a strong JWT_SECRET in .env.');
  const app = express();
  const hops=process.env.TRUST_PROXY_HOPS || '0';
  if (!/^[0-9]$/.test(hops)) throw Error('TRUST_PROXY_HOPS must be a digit from 0 to 9.');
  if (Number(hops)) app.set('trust proxy',Number(hops));
  const {router, requireUser, requireAdmin} = auth(secret);
  app.disable('x-powered-by');
  app.use(express.json({limit: '16kb'}));
  app.use(express.static(fileURLToPath(new URL('../../frontend/dist/', import.meta.url))));
  app.use('/api', (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
  });
  app.get('/api/health', (req, res) => res.set('X-Match-Time',String(Date.now())).json({status: 'ok'}));
  app.use('/api/auth', router);
  app.get('/api/matches', (req, res) => res.json({matches: [simulator.snapshot()]}));
  app.param('id', (req, res, next, id) => {
    if (id !== 'demo') return res.status(404).json({error: 'Unknown match.'});
    next();
  });
  const model = options?.model ?? createModel();
  mountCommunity(app,simulator,requireUser,{moderator:createModerator(process.env,fetch,model), ...options});
  app.locals.insights = mountInsights(app,simulator,model);
  app.locals.alerts = mountAlerts(app, simulator, requireUser,
    options?.pushConfig ?? pushConfig(process.env), options?.sendPush);
  app.get('/api/matches/:id/balls', async (req, res) => {
    const since = req.query.since ?? '0';
    if (typeof since !== 'string' || !/^\d+$/.test(since) || !Number.isSafeInteger(Number(since))) {
      return res.status(400).json({error: 'since must be a nonnegative integer.'});
    }
    // Stream the full requested range without allocating the whole history in RAM.
    const cursor = Ball.find({matchId: req.params.id, seq: {$gt: Number(since)}})
      .select('-_id').sort({seq: 1}).lean().cursor();
    res.type('json');
    let first = true;
    try {
      for await (const row of cursor) {
        if (res.destroyed) return;
        const ready = res.write((first ? '{"balls":[' : ',') + JSON.stringify({type: 'ball', ...row}));
        first = false;
        if (!ready) await waitForDrain(res);
      }
      res.end(first ? '{"balls":[]}' : ']}');
    } finally {
      await cursor.close();
    }
  });
  app.post('/api/matches/:id/simulate', requireUser, requireAdmin, async (req, res) => {
    res.json(await simulator.tick());
  });
  app.use((req, res) => res.status(404).json({error: 'Route not found.'}));
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.status === 400 || error.status === 413) {
      return res.status(error.status).json({error: 'Invalid or oversized request.'});
    }
    console.error('Request failed:', error.name);
    res.status(500).json({error: 'Server error.'});
  });
  return app;
}

function waitForDrain(res) {
  return new Promise(resolve => {
    function resume() {
      res.off('drain', resume);
      res.off('close', resume);
      resolve();
    }
    res.once('drain', resume);
    res.once('close', resume);
  });
}
