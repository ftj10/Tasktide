const Anthropic = require('@anthropic-ai/sdk');

function failure(error) {
  let status = error?.status;
  if (!status || status === 200) {
    status = {
      authentication_error: 401, invalid_request_error: 400, billing_error: 402,
      permission_error: 403, not_found_error: 404, request_too_large: 413,
      rate_limit_error: 429, overloaded_error: 529, api_error: 500,
    }[error?.type];
  }
  if (status === 401) return 'wrong_key';
  if (status === 402) return 'no_credit';
  if (status === 403 || status === 404) return 'no_model';
  if (status === 413) return 'too_long';
  if (status === 429 && ['enforced_spend_limit_reached', 'contract_spend_limit_reached'].includes(error.errorCode)) return 'no_credit';
  if (status === 429 || (status >= 500 && status < 600)) return 'busy';
  if (status === 400 && typeof error.apiMessage === 'string') {
    const message = error.apiMessage;
    if (message.startsWith('This API key is not scoped to a workspace')) return 'workspace';
    if (message.startsWith('You have reached your specified') || message.startsWith('Your credit balance is too low')) return 'no_credit';
    if (message.startsWith('In order to access this model')) return 'no_model';
    if (message.startsWith('prompt is too long')) return 'too_long';
  }
  return 'no_answer';
}

async function request(key, prompt, { maxTokens, timeout, signal }, checking) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const combined = signal ? AbortSignal.any([signal, controller.signal]) : controller.signal;
  try {
    delete process.env.ANTHROPIC_CUSTOM_HEADERS;
    const client = new Anthropic({
      apiKey: key, authToken: null, baseURL: 'https://api.anthropic.com', maxRetries: 0,
      logLevel: 'off', openTelemetry: false, fetchOptions: { redirect: 'error' },
    });
    const message = await client.beta.messages.stream({
      model: 'claude-opus-5-6', output_config: { effort: 'medium' }, max_tokens: maxTokens,
      ...(Array.isArray(prompt) ? { messages: prompt, cache_control: { type: 'ephemeral' } }
        : { messages: [{ role: 'user', content: prompt }] }),
      betas: ['server-side-fallback-2026-07-01'], fallbacks: 'default',
    }, { signal: combined, timeout }).finalMessage();
    if (checking) return {};
    if (['max_tokens', 'model_context_window_exceeded'].includes(message.stop_reason)) return { reason: 'too_long' };
    if (message.stop_reason === 'refusal') return { reason: 'declined' };
    const text = message.content.filter(block => block.type === 'text').map(block => block.text).join('');
    return text ? { text } : { reason: 'unreadable' };
  } catch (error) {
    return { reason: failure(error) };
  } finally {
    clearTimeout(timer);
  }
}

function ask(key, prompt, options) {
  return request(key, prompt, options, false);
}

async function check(key, signal) {
  const result = await request(key, 'Reply with OK.', { maxTokens: 16, timeout: 30000, signal }, true);
  return result.reason;
}

module.exports = { ask, check };
