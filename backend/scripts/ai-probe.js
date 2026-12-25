// One synthetic moderation request to the candidate model. No DB or server.
import dotenv from 'dotenv';
import { createModel } from '../src/services/llm.js';
import { createModerator } from '../src/services/moderation.js';

dotenv.config({ quiet: true });
const env = { GROQ_API_KEY: process.env.GROQ_API_KEY, GROQ_MODEL: 'openai/gpt-oss-120b' };
if (!env.GROQ_API_KEY?.trim()) {
  console.error('Missing GROQ_API_KEY in the local .env');
  process.exitCode = 1;
} else {
  const model = createModel(env, async (url, options) => {
    const response = await fetch(url, options);
    console.log('HTTP', response.status);
    for (const header of [
      'x-ratelimit-remaining-requests',
      'x-ratelimit-reset-requests',
      'retry-after',
    ]) {
      const value = response.headers.get(header);
      if (value && /^[0-9.dhms]+$/.test(value)) console.log(header, value);
    }
    return response;
  });
  console.log('Testing one friendly message with', model.model);
  try {
    const allowed = await createModerator(env, fetch, model).allow('Great batting today!');
    if (!allowed) throw Error('Blocked');
    console.log('PASS 120B friendly chat');
  } catch {
    console.error('FAIL 120B friendly chat. Provider status:', model.status().last);
    process.exitCode = 1;
  }
}
