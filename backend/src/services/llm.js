// Keys are read only by Node. Groq credentials never go to a custom endpoint.
export function createModel(env = process.env, send = fetch, now = Date.now) {
  const primary = createSingleModel(env, send, now);
  const fallbackID = env.GROQ_FALLBACK_MODEL?.trim();
  if (
    primary.provider !== 'Groq' ||
    primary.model !== 'openai/gpt-oss-20b' ||
    fallbackID !== 'openai/gpt-oss-120b'
  )
    return primary;

  // One optional alternate on a rate limit. Both attempts share a time budget.
  const backup = createSingleModel({ ...env, GROQ_MODEL: fallbackID }, send, now);
  let lastUsed = primary;
  async function complete(system, user, maxTokens) {
    const signal = AbortSignal.timeout(6000);
    try {
      const result = await primary.complete(system, user, maxTokens, signal);
      lastUsed = primary;
      return result;
    } catch (error) {
      lastUsed = primary;
      if (!error.rateLimited || signal.aborted) throw error;
    }
    try {
      return await backup.complete(system, user, maxTokens, signal);
    } finally {
      lastUsed = backup;
    }
  }
  const status = () => ({
    ...lastUsed.status(),
    route: lastUsed === primary ? 'primary' : 'fallback',
  });
  return { ...primary, complete, status };
}

function createSingleModel(env, send, now) {
  const groq = Boolean(env.GROQ_API_KEY?.trim());
  const key = groq ? env.GROQ_API_KEY.trim() : env.CHAT_LLM_KEY?.trim();
  const url = groq ? 'https://api.groq.com/openai/v1/chat/completions' : env.CHAT_LLM_URL?.trim();
  const model = groq ? env.GROQ_MODEL?.trim() || 'openai/gpt-oss-20b' : env.CHAT_LLM_MODEL?.trim();
  const gptOss = groq && ['openai/gpt-oss-20b', 'openai/gpt-oss-120b'].includes(model);
  const endpointOK =
    /^https:\/\//.test(url || '') || /^http:\/\/127\.0\.0\.1:\d+\//.test(url || '');
  const enabled = Boolean(endpointOK && model);
  const mode = enabled
    ? 'llm'
    : url || model || key || env.GROQ_MODEL?.trim()
      ? 'unavailable'
      : 'rules';
  const provider = !enabled ? 'local rules' : groq ? 'Groq' : 'custom model';
  let resume = 0;
  let quotaUntil = 0;
  let last = 'untested';
  async function complete(system, user, maxTokens = 64, signal = AbortSignal.timeout(6000)) {
    if (!enabled) throw Error('No language model configured');
    if (now() < resume) {
      const error = Error('AI temporarily paused after provider error');
      error.rateLimited = now() < quotaUntil;
      throw error;
    }
    let rateLimited = false;
    try {
      const response = await send(url, {
        method: 'POST',
        signal,
        redirect: 'error',
        headers: {
          'Content-Type': 'application/json',
          ...(key && { Authorization: 'Bearer ' + key }),
        },
        body: JSON.stringify({
          model,
          temperature: 0,
          // GPT-OSS needs room for reasoning even when the final answer is a single label.
          ...(gptOss
            ? {
                max_completion_tokens: Math.max(512, maxTokens),
                reasoning_effort: 'low',
                include_reasoning: false,
              }
            : groq
              ? { max_completion_tokens: maxTokens }
              : { max_tokens: maxTokens }),
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        }),
      });
      if (!response.ok) {
        const delay = Number(response.headers?.get('retry-after'));
        rateLimited = response.status === 429;
        if (rateLimited) {
          const seconds = Number.isFinite(delay) ? Math.max(60, delay) : 60;
          quotaUntil = Math.max(quotaUntil, now() + seconds * 1000);
        }
        resume = Math.max(resume, rateLimited ? quotaUntil : now() + 20000);
        last = 'HTTP ' + response.status;
        const payload = await response.json().catch(() => null);
        // Only report known codes. Never echo raw text, credentials or request content.
        const code = payload?.error?.code;
        if (
          [
            'model_not_found',
            'model_decommissioned',
            'model_permission_blocked',
            'invalid_api_key',
            'rate_limit_exceeded',
            'invalid_request_error',
          ].includes(code)
        ) {
          last += ' (' + code + ')';
        }
        throw Error('Provider returned ' + last);
      }
      const choice = (await response.json()).choices?.[0];
      if (choice?.finish_reason === 'length') {
        last = 'output truncated';
        resume = Math.max(resume, now() + 10000);
        throw Error(last);
      }
      const text = choice?.message?.content;
      if (typeof text !== 'string' || !text.trim()) throw Error('Empty response');
      last = 'connected';
      return text.trim();
    } catch {
      if (now() >= resume) {
        last = 'unreachable';
        resume = Math.max(resume, now() + 10000);
      }
      const error = Error(
        'Model request failed (' + last + '). Check connection, model, key and quota.'
      );
      error.rateLimited = rateLimited;
      throw error;
    }
  }
  return { mode, enabled, provider, model, complete, status: () => ({ mode, provider, last }) };
}
