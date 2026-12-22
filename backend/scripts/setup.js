import {readFileSync, writeFileSync, existsSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
if (existsSync('.env')) {
  console.log('Kept existing .env unchanged.');
} else {
  const template = readFileSync('.env.example', 'utf8');
  const secret = randomBytes(48).toString('hex');
  writeFileSync('.env', template.replace(/^JWT_SECRET=$/m, 'JWT_SECRET=' + secret),
    {flag: 'wx', mode: 0o600});
  console.log('Created .env with a fresh JWT secret. Keep this file private.');
}
