/**
 * Multi-provider cloud LLM routing for Lobster Console.
 * Keys may be saved from Console into backend config, or set as env:
 * ANTHROPIC_API_KEY, XAI_API_KEY/GROK_API_KEY, OPENAI_API_KEY,
 * GEMINI_API_KEY/GOOGLE_API_KEY, BRAVE_SEARCH_API_KEY.
 * Console-saved keys win over env. API responses never return raw keys.
 */

export const LLM_SECRET_IDS = ['anthropic', 'xai', 'openai', 'google', 'brave'];
const MASKED_SECRET = '••••••••';

let configLoader = () => ({});

export function bindCloudLlmConfig(loader) {
  configLoader = typeof loader === 'function' ? loader : () => ({});
}

function currentConfig() {
  try {
    return configLoader() || {};
  } catch {
    return {};
  }
}

export const CLOUD_PROVIDERS = {
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic Claude',
    defaultModel: 'claude-sonnet-5-5',
    models: [
      { id: 'claude-sonnet-5-5', label: 'Claude Sonnet 5.5' },
      { id: 'claude-opus-5-6', label: 'Claude Opus 5.6' },
    ],
    keyNames: ['ANTHROPIC_API_KEY'],
  },
  xai: {
    id: 'xai',
    label: 'xAI Grok',
    defaultModel: 'grok-4.7',
    models: [
      { id: 'grok-4.7', label: 'Grok 4.7' },
      { id: 'grok-4.6', label: 'Grok 4.6' },
      { id: 'grok-4.3', label: 'Grok 4.3' },
    ],
    keyNames: ['XAI_API_KEY', 'GROK_API_KEY'],
  },
  openai: {
    id: 'openai',
    label: 'OpenAI',
    defaultModel: 'gpt-6.2-sol',
    models: [
      { id: 'gpt-6.3-astra', label: 'GPT-6.3 Astra' },
      { id: 'gpt-6.2-sol', label: 'GPT-6.2 Sol' },
      { id: 'gpt-6.1-terra', label: 'GPT-6.1 Terra' },
      { id: 'gpt-6-luna', label: 'GPT-6 Luna' },
    ],
    keyNames: ['OPENAI_API_KEY'],
  },
  google: {
    id: 'google',
    label: 'Google Gemini',
    defaultModel: 'gemini-4-neon',
    models: [
      { id: 'gemini-4-neon', label: 'Gemini 4 Neon' },
      { id: 'gemini-4-carbon', label: 'Gemini 4 Carbon' },
      { id: 'gemini-helium', label: 'Gemini Helium' },
      { id: 'gemini-3.8-flash', label: 'Gemini 3.8 Flash' },
    ],
    keyNames: ['GEMINI_API_KEY', 'GOOGLE_API_KEY', 'GOOGLE_AI_API_KEY'],
  },
};

const RETIRED_CLAUDE_MODELS = new Set([
  'claude-sonnet-4-20250514',
  'claude-sonnet-4-5',
  'claude-sonnet-4-5-20250929',
  'claude-3-5-sonnet-20241022',
  'claude-3-7-sonnet-20250219',
  'claude-opus-4-20250514',
  'claude-opus-4-1-20250805',
]);

function envKey(names) {
  for (const name of names) {
    const value = String(process.env[name] || '').trim();
    if (value) return value;
  }
  return '';
}

export function inferProviderFromModel(model) {
  const id = String(model || '').trim().toLowerCase();
  if (!id) return null;
  if (id.startsWith('claude') || id.startsWith('anthropic')) return 'anthropic';
  if (id.startsWith('grok')) return 'xai';
  if (id.startsWith('gpt-') || id.startsWith('o1') || id.startsWith('o3') || id.startsWith('o4')) return 'openai';
  if (id.startsWith('gemini')) return 'google';
  return null;
}

function configSecret(id) {
  return String(currentConfig()?.llm?.keys?.[id] || '').trim();
}

export function getProviderApiKey(provider) {
  const fromCfg = configSecret(provider);
  if (fromCfg) return fromCfg;
  const spec = CLOUD_PROVIDERS[provider];
  return spec ? envKey(spec.keyNames) : '';
}

export function getBraveApiKey() {
  const fromCfg = configSecret('brave');
  if (fromCfg) return fromCfg;
  return String(process.env.BRAVE_SEARCH_API_KEY || '').trim();
}

export function getLlmSecretStatus() {
  const status = {};
  for (const [id, spec] of Object.entries(CLOUD_PROVIDERS)) {
    const fromConfig = Boolean(configSecret(id));
    const fromEnv = Boolean(envKey(spec.keyNames));
    status[id] = { configured: fromConfig || fromEnv, fromConfig, fromEnv };
  }
  const braveFromConfig = Boolean(configSecret('brave'));
  const braveFromEnv = Boolean(String(process.env.BRAVE_SEARCH_API_KEY || '').trim());
  status.brave = {
    configured: braveFromConfig || braveFromEnv,
    fromConfig: braveFromConfig,
    fromEnv: braveFromEnv,
  };
  return status;
}

export function mergeLlmKeysOnSave(incomingLlm = {}, prevLlm = {}) {
  const prevKeys = prevLlm?.keys && typeof prevLlm.keys === 'object' ? prevLlm.keys : {};
  const incomingKeys = incomingLlm?.keys && typeof incomingLlm.keys === 'object' ? incomingLlm.keys : {};
  const clear = incomingLlm?.clearKeys && typeof incomingLlm.clearKeys === 'object' ? incomingLlm.clearKeys : {};
  const next = {};
  for (const id of LLM_SECRET_IDS) {
    if (clear[id] === true) {
      next[id] = '';
      continue;
    }
    const typed = String(incomingKeys[id] || '').trim();
    if (!typed || typed === MASKED_SECRET) next[id] = String(prevKeys[id] || '').trim();
    else next[id] = typed;
  }
  return next;
}

export function publicLlmKeyFields() {
  const status = getLlmSecretStatus();
  const keys = {};
  const keysConfigured = {};
  const keysFromEnv = {};
  const keysFromConfig = {};
  for (const id of LLM_SECRET_IDS) {
    keys[id] = '';
    keysConfigured[id] = !!status[id]?.configured;
    keysFromConfig[id] = !!status[id]?.fromConfig;
    keysFromEnv[id] = !!status[id]?.fromEnv && !status[id]?.fromConfig;
  }
  return { keys, keysConfigured, keysFromEnv, keysFromConfig };
}

export function resolveChiefOfStaffModels(cfg = {}) {
  const assignedRaw = Array.isArray(cfg?.chiefOfStaff?.modelProviders)
    ? cfg.chiefOfStaff.modelProviders
    : Object.keys(CLOUD_PROVIDERS);
  const assigned = [...new Set(assignedRaw.map((id) => String(id || '').trim().toLowerCase()).filter((id) => CLOUD_PROVIDERS[id]))];
  const models = cfg?.chiefOfStaff?.models && typeof cfg.chiefOfStaff.models === 'object' ? cfg.chiefOfStaff.models : {};
  const ready = [];
  for (const id of assigned) {
    if (!isProviderConfigured(id)) continue;
    const spec = CLOUD_PROVIDERS[id];
    let model = String(models[id] || '').trim() || spec.defaultModel;
    if (id === 'anthropic' && RETIRED_CLAUDE_MODELS.has(model)) model = spec.defaultModel;
    const inferred = inferProviderFromModel(model);
    if (inferred && inferred !== id) model = spec.defaultModel;
    ready.push({ provider: id, model, label: spec.label });
  }
  if (ready.length) return ready;
  const active = resolveActiveCloudSelection(cfg);
  if (isProviderConfigured(active.provider)) {
    return [{ provider: active.provider, model: active.model, label: active.label }];
  }
  return [];
}

export function isProviderConfigured(provider) {
  return Boolean(getProviderApiKey(provider));
}

export function listConfiguredProviders() {
  return Object.keys(CLOUD_PROVIDERS).filter((id) => isProviderConfigured(id));
}

export function cloudLlmReady() {
  return listConfiguredProviders().length > 0;
}

export function getCloudProviderStatus() {
  const providers = {};
  for (const [id, spec] of Object.entries(CLOUD_PROVIDERS)) {
    const secrets = getLlmSecretStatus()[id] || {};
    providers[id] = {
      id,
      label: spec.label,
      configured: isProviderConfigured(id),
      fromConfig: !!secrets.fromConfig,
      fromEnv: !!secrets.fromEnv,
      defaultModel: spec.defaultModel,
      models: spec.models,
      keyNames: spec.keyNames,
    };
  }
  return providers;
}

export function resolveCloudSelection(cfg = {}, env = process.env) {
  const llm = cfg?.llm || {};
  const requestedProvider = String(llm.cloudProvider || env.LLM_CLOUD_PROVIDER || '').trim().toLowerCase();
  const requestedModel = String(llm.cloudModel || env.ANTHROPIC_MODEL || env.LLM_CLOUD_MODEL || '').trim();
  let provider = CLOUD_PROVIDERS[requestedProvider] ? requestedProvider : inferProviderFromModel(requestedModel) || 'anthropic';
  const spec = CLOUD_PROVIDERS[provider];
  let model = requestedModel;
  if (provider === 'anthropic' && (!model || RETIRED_CLAUDE_MODELS.has(model))) {
    model = spec.defaultModel;
  }
  if (!model) model = spec.defaultModel;
  // If the saved model belongs to another provider, keep the explicit provider and its default model.
  const inferred = inferProviderFromModel(model);
  if (inferred && inferred !== provider) model = spec.defaultModel;
  return { provider, model, label: spec.label };
}

export function resolveActiveCloudSelection(cfg = {}) {
  const selected = resolveCloudSelection(cfg);
  if (isProviderConfigured(selected.provider)) {
    return { ...selected, fallback: false };
  }
  const fallbackProvider = listConfiguredProviders()[0];
  if (!fallbackProvider) return { ...selected, fallback: false, configured: false };
  const spec = CLOUD_PROVIDERS[fallbackProvider];
  return {
    provider: fallbackProvider,
    model: spec.defaultModel,
    label: spec.label,
    fallback: true,
    requestedProvider: selected.provider,
    configured: true,
  };
}

function clipError(text, max = 280) {
  return String(text || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

async function fetchJson(url, { headers, body, timeoutMs }) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      method: 'POST',
      signal: ctrl.signal,
      headers,
      body: JSON.stringify(body),
    });
    const payload = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, payload };
  } finally {
    clearTimeout(timer);
  }
}

function openAiCompatText(payload) {
  const choice = payload?.choices?.[0]?.message?.content;
  if (typeof choice === 'string') return choice.trim();
  if (Array.isArray(choice)) {
    return choice
      .map((part) => (typeof part === 'string' ? part : part?.text || ''))
      .join('\n')
      .trim();
  }
  if (typeof payload?.output_text === 'string') return payload.output_text.trim();
  return '';
}

function geminiText(payload) {
  const parts = payload?.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return '';
  return parts
    .map((part) => (typeof part?.text === 'string' ? part.text : ''))
    .join('\n')
    .trim();
}

async function askOpenAiCompat({ baseUrl, apiKey, model, systemPrompt, userContent, maxTokens, timeoutMs, label }) {
  const body = {
    model,
    max_tokens: maxTokens,
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: userContent },
    ],
  };
  let attempt = await fetchJson(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
    timeoutMs,
    headers: {
      'content-type': 'application/json',
      authorization: `Bearer ${apiKey}`,
    },
    body,
  });
  const errMsg = String(attempt.payload?.error?.message || '');
  if (!attempt.ok && /max_completion_tokens|max_tokens/i.test(errMsg)) {
    const retryBody = { ...body, max_completion_tokens: maxTokens };
    delete retryBody.max_tokens;
    attempt = await fetchJson(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
      timeoutMs,
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${apiKey}`,
      },
      body: retryBody,
    });
  }
  if (!attempt.ok) {
    throw new Error(`${label} ${attempt.status}: ${clipError(attempt.payload?.error?.message || attempt.payload?.error || 'request failed')}`);
  }
  const text = openAiCompatText(attempt.payload);
  if (!text) throw new Error(`${label} returned no text`);
  return text;
}

async function askGemini({ apiKey, model, systemPrompt, userContent, maxTokens, timeoutMs }) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
  const attempt = await fetchJson(url, {
    timeoutMs,
    headers: { 'content-type': 'application/json' },
    body: {
      systemInstruction: { parts: [{ text: systemPrompt }] },
      contents: [{ role: 'user', parts: [{ text: userContent }] }],
      generationConfig: { maxOutputTokens: maxTokens },
    },
  });
  if (!attempt.ok) {
    throw new Error(`Gemini ${attempt.status}: ${clipError(attempt.payload?.error?.message || 'request failed')}`);
  }
  const text = geminiText(attempt.payload);
  if (!text) throw new Error('Gemini returned no text');
  return text;
}

export async function askCloudProvider({
  provider,
  model,
  query,
  context = '',
  systemPrompt,
  maxTokens = 8192,
  timeoutMs = 90000,
  askClaude,
}) {
  const userContent = context ? `Context:\n${context}\n\n---\n\nCEO Question: ${query}` : query;
  if (provider === 'anthropic') {
    if (typeof askClaude !== 'function') throw new Error('Claude AI not configured');
    return askClaude(query, context, 0, systemPrompt, { maxTokens, timeoutMs, model });
  }
  const apiKey = getProviderApiKey(provider);
  if (!apiKey) {
    const spec = CLOUD_PROVIDERS[provider];
    throw new Error(`${spec?.label || provider} is not configured. Set ${(spec?.keyNames || []).join(' or ')}.`);
  }
  if (provider === 'xai') {
    const bases = [
      String(process.env.XAI_API_BASE || '').trim(),
      'https://api.grok.com/v1',
      'https://api.x.ai/v1',
    ].filter(Boolean);
    let lastError = null;
    for (const baseUrl of bases) {
      try {
        return await askOpenAiCompat({
          baseUrl,
          apiKey,
          model,
          systemPrompt,
          userContent,
          maxTokens,
          timeoutMs,
          label: 'Grok',
        });
      } catch (e) {
        lastError = e;
      }
    }
    throw lastError || new Error('Grok request failed');
  }
  if (provider === 'openai') {
    return askOpenAiCompat({
      baseUrl: String(process.env.OPENAI_API_BASE || 'https://api.openai.com/v1').trim(),
      apiKey,
      model,
      systemPrompt,
      userContent,
      maxTokens,
      timeoutMs,
      label: 'OpenAI',
    });
  }
  if (provider === 'google') {
    return askGemini({ apiKey, model, systemPrompt, userContent, maxTokens, timeoutMs });
  }
  throw new Error(`Unknown cloud provider: ${provider}`);
}

function pushHit(hits, seen, hit, limit) {
  const title = String(hit?.title || '').trim().slice(0, 160);
  const snippet = String(hit?.snippet || '').trim().slice(0, 280);
  const url = String(hit?.url || '').trim().slice(0, 400);
  if (!title && !snippet) return;
  const key = `${url}::${title}`;
  if (seen.has(key)) return;
  seen.add(key);
  hits.push({ title, snippet, url, query: hit.query });
}

function collectUrlCitations(node, hits, seen, query, limit) {
  if (!node || hits.length >= limit) return;
  if (Array.isArray(node)) {
    for (const item of node) collectUrlCitations(item, hits, seen, query, limit);
    return;
  }
  if (typeof node !== 'object') return;
  const url = node.url || node.uri;
  const title = node.title || node.name;
  if (url && (node.type === 'url_citation' || node.web || title)) {
    pushHit(hits, seen, { title: title || url, snippet: node.cited_text || node.snippet || '', url, query }, limit);
  }
  for (const value of Object.values(node)) collectUrlCitations(value, hits, seen, query, limit);
}

export async function searchWithCloudProvider(provider, query, { model, limit = 3, timeoutMs = 60000 } = {}) {
  const apiKey = getProviderApiKey(provider);
  if (!apiKey) return { hits: [], error: `${provider}_unconfigured` };
  const spec = CLOUD_PROVIDERS[provider];
  const useModel = model || spec?.defaultModel;
  try {
    if (provider === 'xai') {
      const bases = [String(process.env.XAI_API_BASE || '').trim(), 'https://api.grok.com/v1', 'https://api.x.ai/v1'].filter(Boolean);
      let lastError = 'grok_search_failed';
      for (const baseUrl of bases) {
        const attempt = await fetchJson(`${baseUrl.replace(/\/$/, '')}/responses`, {
          timeoutMs,
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${apiKey}`,
          },
          body: {
            model: useModel,
            input: `Search the public web for this query and report current findings with source URLs:\n${query}`,
            tools: [{ type: 'web_search' }],
          },
        });
        if (!attempt.ok) {
          lastError = attempt.payload?.error?.message || `grok_http_${attempt.status}`;
          continue;
        }
        const hits = [];
        collectUrlCitations(attempt.payload, hits, new Set(), query, limit);
        return { hits, error: hits.length ? null : 'grok_search_empty' };
      }
      return { hits: [], error: lastError };
    }
    if (provider === 'openai') {
      const attempt = await fetchJson('https://api.openai.com/v1/responses', {
        timeoutMs,
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${apiKey}`,
        },
        body: {
          model: useModel,
          input: `Search the public web for this query and report current findings with source URLs:\n${query}`,
          tools: [{ type: 'web_search' }],
        },
      });
      if (!attempt.ok) {
        return { hits: [], error: attempt.payload?.error?.message || `openai_http_${attempt.status}` };
      }
      const hits = [];
      collectUrlCitations(attempt.payload, hits, new Set(), query, limit);
      return { hits, error: hits.length ? null : 'openai_search_empty' };
    }
    if (provider === 'google') {
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(useModel)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const attempt = await fetchJson(url, {
        timeoutMs,
        headers: { 'content-type': 'application/json' },
        body: {
          contents: [{ role: 'user', parts: [{ text: `Search the public web for this query and report current findings with source URLs:\n${query}` }] }],
          tools: [{ google_search: {} }],
        },
      });
      if (!attempt.ok) {
        return { hits: [], error: attempt.payload?.error?.message || `gemini_http_${attempt.status}` };
      }
      const hits = [];
      const chunks = attempt.payload?.candidates?.[0]?.groundingMetadata?.groundingChunks || [];
      const seen = new Set();
      for (const chunk of chunks) {
        pushHit(hits, seen, {
          title: chunk?.web?.title || chunk?.web?.uri,
          snippet: '',
          url: chunk?.web?.uri,
          query,
        }, limit);
        if (hits.length >= limit) break;
      }
      return { hits, error: hits.length ? null : 'gemini_search_empty' };
    }
    return { hits: [], error: `${provider}_search_unsupported` };
  } catch (e) {
    return { hits: [], error: e.name === 'AbortError' ? `${provider}_timeout` : e.message };
  }
}
