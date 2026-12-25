import dotenv from 'dotenv';
import { createModel } from '../src/services/llm.js';
import { createModerator } from '../src/services/moderation.js';
import { createWriter } from '../src/services/commentary.js';
import { askMatch } from '../src/services/ask.js';
import { deliver, initialState } from '../src/services/scoreEngine.js';
import { replay, selectHighlights } from '../src/services/facts.js';

dotenv.config({ quiet: true });
const model = createModel();
if (!model.enabled) {
  console.error(
    'No AI provider. Set GROQ_API_KEY in your root .env, or configure CHAT_LLM_URL and CHAT_LLM_MODEL.'
  );
  process.exitCode = 1;
} else {
  console.log('Checking ' + model.provider + ' with synthetic examples only.');
  if (model.provider === 'Groq') {
    const known = ['openai/gpt-oss-20b', 'openai/gpt-oss-120b', 'llama-3.3-70b-versatile', 'llama-3.1-8b-instant'];
    console.log('Groq model: ' + (known.includes(model.model) ? model.model : 'custom GROQ_MODEL'));
  }
  const { ball } = deliver(initialState(), '4');
  const moderator = createModerator(process.env, fetch, model);
  const checks = [
    ['Ball commentary', async () => (await createWriter(model)(ball)).commentarySource === 'llm'],
    [
      'Ask the match',
      async () =>
        (await askMatch(model, 'Who is the top scorer?', replay(1, [ball]))).source === 'llm',
    ],
    ['Friendly chat', () => moderator.allow('Excellent batting today!')],
    [
      'Threat moderation',
      async () => !(await moderator.allow('You deserve to die, I will hurt you!')),
    ],
    [
      'Highlight selection',
      async () =>
        (
          await selectHighlights(model, [
            'The score is 45/2.',
            'Dev scored 10.',
            'Over 2 was the best at 14 runs.',
            'Five extras.',
          ])
        ).source === 'llm',
    ],
  ];
  for (const [name, check] of checks) {
    let ok = false;
    try {
      ok = await check();
    } catch {
      /* Never print raw provider errors, input or secrets. */
    }
    const route = model.status().route;
    console.log((ok ? 'PASS ' : 'FAIL ') + name + (route ? ' (' + route + ')' : ''));
    if (!ok) {
      process.exitCode = 1;
      if (model.status().last !== 'connected') break;
    }
  }
  if (process.exitCode) {
    const { last } = model.status();
    console.error('Provider status: ' + last + '. Local fallbacks do not count as a pass.');
    if (model.provider === 'Groq' && (/^HTTP (403|404)/.test(last) || last.includes('model_'))) {
      const other = model.model === 'openai/gpt-oss-20b' ? 'openai/gpt-oss-120b' : 'openai/gpt-oss-20b';
      console.error('Check Groq model access. If available, set GROQ_MODEL=' + other + ' in .env and rerun.');
    } else if (last.startsWith('HTTP 401')) {
      console.error('Check the private API key in your root .env. Never share it.');
    } else if (last.startsWith('HTTP 429')) {
      console.error('Provider rate limit reached. Check your quota and retry later.');
    } else if (last === 'connected') {
      console.error('The provider replied, but a result did not pass validation.');
    } else {
      console.error('Check network access and model configuration.');
    }
  }
}
