import {attachHub} from './websocket/hub.js';
import dotenv from 'dotenv';
import {once} from 'node:events';
import {connectDatabase} from './database.js';
import {createSimulator} from './services/simulator.js';
import {createApp} from './app.js';

dotenv.config({quiet: true});
const {MONGODB_URI, JWT_SECRET, PORT = '5000', NODE_ENV} = process.env;
const host = NODE_ENV === 'production' ? '0.0.0.0' : '127.0.0.1';
let disconnect;
try {
  if (!JWT_SECRET) throw new Error('Run npm run setup first.');
  disconnect = await connectDatabase({uri: MONGODB_URI});
  const simulator = await createSimulator();
  const app = createApp(simulator, JWT_SECRET);
  const server = app.listen(Number(PORT), host);
  await once(server, 'listening');
  const stopHub = attachHub(server, simulator);
  simulator.start();
  console.log('Krikbuzz Live at http://' + host + ':' + PORT + ' | Last seq ' + simulator.snapshot().seq);
  async function shutdown() {
    stopHub();
    server.close();
    await simulator.stop();
    await Promise.all([app.locals.insights.flush(), app.locals.alerts.flush()]);
    await disconnect();
  }
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
} catch (error) {
  if (disconnect) await disconnect();
  if (error.code === 'EADDRINUSE' && error.syscall === 'listen') {
    console.error('Database connected, but port ' + PORT + ' is already in use.');
    console.error('Stop any previous Krikbuzz process before restarting. Use one match simulator per database.');
  } else console.error('Startup failed:', error.name, error.code || '',
    error.message.replace(/mongodb(\+srv)?:\/\/\S+/gi, '[private database URL]'));
  process.exitCode = 1;
}
