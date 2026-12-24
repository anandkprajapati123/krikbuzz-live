import dotenv from 'dotenv';
import { createModel } from '../src/services/llm.js';
import { pushConfig } from '../src/services/push.js';
dotenv.config({ quiet: true });
const env = process.env;
function check(name, ok) {
  if (!ok) process.exitCode = 1;
  console.log((ok ? 'OK    ' : 'CHECK ') + name);
}
const db = env.MONGODB_URI?.trim() || '';
const model = createModel(env);
check('JWT_SECRET has at least 32 characters', env.JWT_SECRET?.length >= 32);
check(
  'External MongoDB URI includes a database name',
  /^mongodb(?:\+srv)?:\/\/[^/\s]+\/[^/?\s]+(?:\?.*)?$/.test(db) &&
    !/@?(?:localhost|127\.0\.0\.1|\[::1\])[:/]/i.test(db)
);
check(
  'Hosted LLM is configured',
  model.enabled && (model.provider === 'Groq' || env.CHAT_LLM_URL?.startsWith('https://'))
);
check(
  'TRUST_PROXY_HOPS is a single digit (default 0)',
  /^[0-9]$/.test(env.TRUST_PROXY_HOPS || '0')
);
console.log('Optional wicket alerts: ' + (pushConfig(env) ? 'configured' : 'off'));
console.log('Settings check only. No credentials printed and no network requests made.');
