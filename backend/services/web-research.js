/**
 * Public web research for Chief of Staff improve / invent cycles.
 * Uses Brave Search when a Brave key is set, plus every configured cloud
 * provider's web search (Claude, Grok, OpenAI, Gemini) when CoS asks for a
 * full fan-out. Challenge pages and empty scrapes never count as hits.
 */

import {
  getBraveApiKey,
  getProviderApiKey,
  isProviderConfigured,
  listConfiguredProviders,
  resolveActiveCloudSelection,
  resolveCloudSelection,
  searchWithCloudProvider,
  CLOUD_PROVIDERS,
} from './cloud-llm.js';

const CHALLENGE_RE =
  /bots use duckduckgo|complete the following challenge|anomaly-modal|unusual traffic from your computer network|captcha/i;

const DEFAULT_MODEL = 'claude-sonnet-5-5';

export function isUsableHit(hit) {
  const title = String(hit?.title || '').trim();
  const snippet = String(hit?.snippet || '').trim();
  const url = String(hit?.url || '').trim();
  if (!title && !snippet && !url) return false;
  if (CHALLENGE_RE.test(`${title} ${snippet} ${url}`)) return false;
  if (url && !/^https?:\/\//i.test(url)) return false;
  return Boolean(title || snippet);
}

function clip(value, max) {
  return String(value || '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function normalizeQuery(q) {
  return String(q || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function queriesMatch(a, b) {
  const left = normalizeQuery(a);
  const right = normalizeQuery(b);
  if (!left || !right) return false;
  return left === right || left.includes(right) || right.includes(left);
}

/**
 * Pull real search hits out of a Claude Messages response that used the web_search tool.
 * Search-result blocks carry title/url; citation blocks add a short snippet.
 */
export function extractHitsFromClaudeMessage(message, fallbackQuery = '', limit = 4) {
  const content = Array.isArray(message?.content) ? message.content : [];
  const queryByToolId = new Map();
  const citationsByUrl = new Map();

  for (const block of content) {
    if (block?.type === 'server_tool_use' && block?.name === 'web_search') {
      queryByToolId.set(block.id, String(block.input?.query || fallbackQuery || ''));
    }
    if (block?.type === 'text' && Array.isArray(block.citations)) {
      for (const citation of block.citations) {
        if (citation?.url) citationsByUrl.set(citation.url, citation);
      }
    }
  }

  const hits = [];
  const seen = new Set();
  for (const block of content) {
    if (block?.type !== 'web_search_tool_result') continue;
    if (block?.content?.type === 'web_search_tool_result_error') continue;
    const results = Array.isArray(block.content) ? block.content : [];
    const query = queryByToolId.get(block.tool_use_id) || fallbackQuery;
    for (const result of results) {
      if (result?.type && result.type !== 'web_search_result') continue;
      const url = clip(result?.url, 400);
      const citation = citationsByUrl.get(result?.url) || {};
      const hit = {
        title: clip(result?.title || citation.title, 160),
        snippet: clip(citation.cited_text || result?.page_age || '', 280),
        url,
        query,
      };
      const key = `${hit.url}::${hit.title}`;
      if (!isUsableHit(hit) || seen.has(key)) continue;
      seen.add(key);
      hits.push(hit);
      if (hits.length >= limit) return hits;
    }
  }
  return hits;
}

export function mergeSearchHits(hitGroups, limit = 8) {
  const hits = [];
  const seen = new Set();
  for (const group of hitGroups || []) {
    for (const hit of group || []) {
      if (!isUsableHit(hit)) continue;
      const key = String(hit.url || `${hit.title}::${hit.snippet}` || '')
        .trim()
        .toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      hits.push(hit);
      if (hits.length >= limit) return hits;
    }
  }
  return hits;
}

export function extractBraveHits(payload, query, limit = 4) {
  const results = Array.isArray(payload?.web?.results) ? payload.web.results : [];
  const hits = [];
  for (const result of results) {
    const hit = {
      title: clip(result?.title, 160),
      snippet: clip(result?.description || result?.snippet, 280),
      url: clip(result?.url, 400),
      query,
    };
    if (!isUsableHit(hit)) continue;
    hits.push(hit);
    if (hits.length >= limit) break;
  }
  return hits;
}

async function mapPool(items, concurrency, worker) {
  const out = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const idx = next;
      next += 1;
      out[idx] = await worker(items[idx], idx);
    }
  }
  const n = Math.max(1, Math.min(concurrency, items.length || 1));
  await Promise.all(Array.from({ length: n }, run));
  return out;
}

export function createWebResearch(deps = {}) {
  const { loadConfig, getCloudModel } = deps;

  function currentConfig() {
    try {
      return typeof loadConfig === 'function' ? loadConfig() : {};
    } catch {
      return {};
    }
  }

  function resolveModel() {
    const cfg = currentConfig();
    const cosClaude = String(cfg?.chiefOfStaff?.models?.anthropic || '').trim();
    if (cosClaude) return cosClaude;
    const selected = resolveCloudSelection(cfg);
    if (selected.provider === 'anthropic') return selected.model;
    if (typeof getCloudModel === 'function') {
      const maybeClaude = getCloudModel(CLOUD_PROVIDERS.anthropic.defaultModel);
      if (maybeClaude) return maybeClaude;
    }
    return CLOUD_PROVIDERS.anthropic.defaultModel || DEFAULT_MODEL;
  }

  function braveKey() {
    return getBraveApiKey();
  }

  function anthropicKey() {
    return getProviderApiKey('anthropic');
  }

  function searchModelFor(provider) {
    const cfg = currentConfig();
    const assigned = String(cfg?.chiefOfStaff?.models?.[provider] || '').trim();
    if (assigned) return assigned;
    const selected = resolveCloudSelection(cfg);
    if (selected.provider === provider) return selected.model;
    return CLOUD_PROVIDERS[provider]?.defaultModel;
  }

  async function searchBrave(query, limit = 4) {
    const key = braveKey();
    if (!key) return { hits: [], error: 'brave_unconfigured' };
    const url = `https://api.search.brave.com/res/v1/web/search?q=${encodeURIComponent(query)}&count=${Math.max(limit, 5)}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 15000);
    try {
      const res = await fetch(url, {
        signal: ctrl.signal,
        headers: {
          Accept: 'application/json',
          'X-Subscription-Token': key,
        },
      });
      if (!res.ok) {
        return { hits: [], error: `brave_http_${res.status}` };
      }
      const payload = await res.json();
      return { hits: extractBraveHits(payload, query, limit), error: null };
    } catch (e) {
      return { hits: [], error: e.name === 'AbortError' ? 'brave_timeout' : e.message };
    } finally {
      clearTimeout(timer);
    }
  }

  async function callClaudeSearch(userContent, { maxUses, timeoutMs, withThinking }) {
    const key = anthropicKey();
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const body = {
        model: resolveModel(),
        max_tokens: 4096,
        system:
          'You are a research assistant. You MUST call the web_search tool before answering. Search every query the user lists. After searching, reply with short factual findings and keep the source URLs.',
        messages: [{ role: 'user', content: userContent }],
        tools: [
          {
            type: 'web_search_20250305',
            name: 'web_search',
            max_uses: maxUses,
          },
        ],
      };
      if (withThinking) body.thinking = { type: 'between_tools' };
      const res = await fetch('https://api.anthropic.com/v1/messages', {
        method: 'POST',
        signal: ctrl.signal,
        headers: {
          'content-type': 'application/json',
          'x-api-key': key,
          'anthropic-version': '2023-06-01',
        },
        body: JSON.stringify(body),
      });
      const payload = await res.json().catch(() => ({}));
      return { ok: res.ok, status: res.status, payload };
    } finally {
      clearTimeout(timer);
    }
  }

  async function searchClaude(query, limit = 4) {
    const key = anthropicKey();
    if (!key) return { hits: [], error: 'claude_unconfigured' };
    try {
      let attempt = await callClaudeSearch(
        `Search the public web for this query and report current findings:\n${query}`,
        { maxUses: 3, timeoutMs: 60000, withThinking: true }
      );
      const errMsg = String(attempt.payload?.error?.message || '');
      if (!attempt.ok && /thinking|between_tools/i.test(errMsg)) {
        attempt = await callClaudeSearch(
          `Search the public web for this query and report current findings:\n${query}`,
          { maxUses: 3, timeoutMs: 60000, withThinking: false }
        );
      }
      if (!attempt.ok) {
        return { hits: [], error: attempt.payload?.error?.message || `claude_http_${attempt.status}` };
      }
      const hits = extractHitsFromClaudeMessage(attempt.payload, query, limit);
      const searches = attempt.payload?.usage?.server_tool_use?.web_search_requests || 0;
      if (!hits.length) {
        return {
          hits: [],
          error: searches ? 'claude_search_empty' : 'claude_did_not_search',
        };
      }
      return { hits, error: null };
    } catch (e) {
      return { hits: [], error: e.name === 'AbortError' ? 'claude_timeout' : e.message };
    }
  }

  function groupHitsByRequestedQuery(requested, hits, limit) {
    return requested.map((item) => {
      const matched = hits.filter((hit) => queriesMatch(hit.query, item.query)).slice(0, limit);
      return {
        agentId: item.agentId,
        query: item.query,
        hits: matched.map((hit) => ({ ...hit, query: item.query })),
      };
    });
  }

  async function searchClaudeBatch(items, limit = 3) {
    const key = anthropicKey();
    if (!key) return { items: items.map((item) => ({ ...item, hits: [] })), error: 'claude_unconfigured' };
    const listed = items.map((item, i) => `${i + 1}. ${item.query}`).join('\n');
    const prompt = `Search the public web once for EACH of these queries. Do not skip any query.\n${listed}`;
    try {
      let attempt = await callClaudeSearch(prompt, {
        maxUses: Math.max(items.length, 1),
        timeoutMs: 120000,
        withThinking: true,
      });
      const errMsg = String(attempt.payload?.error?.message || '');
      if (!attempt.ok && /thinking|between_tools/i.test(errMsg)) {
        attempt = await callClaudeSearch(prompt, {
          maxUses: Math.max(items.length, 1),
          timeoutMs: 120000,
          withThinking: false,
        });
      }
      if (!attempt.ok) {
        return {
          items: items.map((item) => ({ ...item, hits: [] })),
          error: attempt.payload?.error?.message || `claude_http_${attempt.status}`,
        };
      }
      const hits = extractHitsFromClaudeMessage(attempt.payload, '', Math.max(limit * items.length, limit));
      let grouped = groupHitsByRequestedQuery(items, hits, limit);
      // If Claude searched but query strings did not line up, keep the hits on the first unmatched row
      // so the proposal model still sees real sources.
      const assigned = grouped.reduce((sum, row) => sum + row.hits.length, 0);
      if (!assigned && hits.length) {
        grouped = grouped.map((row, idx) =>
          idx === 0 ? { ...row, hits: hits.slice(0, limit).map((hit) => ({ ...hit, query: row.query })) } : row
        );
      }
      const searches = attempt.payload?.usage?.server_tool_use?.web_search_requests || 0;
      const hitCount = grouped.reduce((sum, row) => sum + row.hits.length, 0);
      return {
        items: grouped,
        error: hitCount ? null : searches ? 'claude_search_empty' : 'claude_did_not_search',
      };
    } catch (e) {
      return {
        items: items.map((item) => ({ ...item, hits: [] })),
        error: e.name === 'AbortError' ? 'claude_timeout' : e.message,
      };
    }
  }

  function searchProviderOrder() {
    const order = [];
    if (braveKey()) order.push('brave');
    const active = resolveActiveCloudSelection(currentConfig());
    const preferredCloud = active?.provider === 'anthropic' ? 'claude' : active?.provider;
    if (preferredCloud && preferredCloud !== 'brave') {
      if (preferredCloud === 'claude' ? anthropicKey() : isProviderConfigured(preferredCloud)) {
        order.push(preferredCloud);
      }
    }
    for (const provider of listConfiguredProviders()) {
      const mapped = provider === 'anthropic' ? 'claude' : provider;
      if (!order.includes(mapped)) order.push(mapped);
    }
    return order;
  }

  function preferredProvider() {
    return searchProviderOrder()[0] || null;
  }

  async function searchCloud(provider, query, limit = 4) {
    if (provider === 'claude') return searchClaude(query, limit);
    return searchWithCloudProvider(provider, query, { model: searchModelFor(provider), limit });
  }

  async function searchOne(query, limit = 4) {
    const order = searchProviderOrder();
    if (!order.length) return { hits: [], provider: null, error: 'no_search_provider' };
    let last = { hits: [], provider: order[0], error: 'no_usable_hits' };
    for (const provider of order) {
      const found = provider === 'brave' ? await searchBrave(query, limit) : await searchCloud(provider, query, limit);
      last = { ...found, provider };
      if (found.hits?.length) return last;
    }
    return last;
  }

  /**
   * @param {Array<{agentId: string, query: string}>} items
   */
  async function searchQueries(items, { limit = 3, fanout = false } = {}) {
    const list = Array.isArray(items) ? items.filter((item) => item?.query) : [];
    const provider = preferredProvider();
    const providers = searchProviderOrder();
    if (!list.length) {
      return {
        items: [],
        meta: {
          attempted: false,
          used: false,
          provider,
          providers,
          hitCount: 0,
          queryCount: 0,
          error: null,
        },
      };
    }
    if (!provider) {
      return {
        items: list.map((item) => ({ ...item, hits: [] })),
        meta: {
          attempted: true,
          used: false,
          provider: null,
          providers: [],
          hitCount: 0,
          queryCount: list.length,
          error: 'Web research needs BRAVE_SEARCH_API_KEY, or a cloud key with web search (ANTHROPIC_API_KEY, XAI_API_KEY, OPENAI_API_KEY, or GEMINI_API_KEY).',
        },
      };
    }

    if (fanout) {
      return searchQueriesFanout(list, providers, limit);
    }

    const errors = [];
    let results = [];
    let usedProvider = provider;

    if (provider === 'claude') {
      const batched = await searchClaudeBatch(list, limit);
      results = (batched.items || []).map((row) => ({
        ...row,
        hits: (row.hits || []).filter(isUsableHit),
        provider: 'claude',
      }));
      const batchedHits = results.reduce((sum, row) => sum + (row.hits || []).length, 0);
      if (!batchedHits) {
        if (batched.error) errors.push(batched.error);
        results = await mapPool(list, 2, async (item) => {
          const found = await searchClaude(item.query, limit);
          if (found.error && !found.hits.length) errors.push(`${item.query}: ${found.error}`);
          return {
            agentId: item.agentId,
            query: item.query,
            hits: (found.hits || []).filter(isUsableHit).map((hit) => ({
              ...hit,
              query: item.query,
            })),
            provider: 'claude',
          };
        });
      }
    } else {
      const concurrency = provider === 'brave' ? 3 : 2;
      results = await mapPool(list, concurrency, async (item) => {
        const found = await searchOne(item.query, limit);
        if (found.error && !found.hits.length) errors.push(`${item.query}: ${found.error}`);
        if (found.hits?.length && found.provider) usedProvider = found.provider;
        return {
          agentId: item.agentId,
          query: item.query,
          hits: (found.hits || []).filter(isUsableHit).map((hit) => ({
            ...hit,
            query: item.query,
          })),
          provider: found.provider,
        };
      });
    }

    const hitCount = results.reduce((sum, row) => sum + (row.hits || []).length, 0);
    if (hitCount > 0) {
      usedProvider = results.find((row) => row.hits?.length)?.provider || usedProvider;
    }
    return {
      items: results.map(({ provider: _p, ...row }) => row),
      meta: {
        attempted: true,
        used: hitCount > 0,
        provider: usedProvider,
        providers: usedProvider ? [usedProvider] : [],
        hitCount,
        queryCount: list.length,
        error: hitCount > 0 ? null : errors[0] || 'no_usable_hits',
      },
    };
  }

  async function searchQueriesFanout(list, providers, limit) {
    const errors = [];
    const used = new Set();
    const others = providers.filter((id) => id !== 'claude');
    const claudeBatchPromise = providers.includes('claude')
      ? searchClaudeBatch(list, limit)
      : Promise.resolve(null);

    const resultsPromise = mapPool(list, 2, async (item) => {
      const extra = await mapPool(others, Math.max(others.length, 1), async (provider) => {
        const found = provider === 'brave' ? await searchBrave(item.query, limit) : await searchCloud(provider, item.query, limit);
        if (found.error && !found.hits?.length) errors.push(`${item.query} via ${provider}: ${found.error}`);
        return {
          provider,
          hits: (found.hits || []).filter(isUsableHit).map((hit) => ({
            ...hit,
            query: item.query,
            provider,
          })),
        };
      });
      return { item, extra };
    });

    const [batched, pooled] = await Promise.all([claudeBatchPromise, resultsPromise]);
    let claudeRows = null;
    if (providers.includes('claude')) {
      const batchedHits = (batched?.items || []).reduce((sum, row) => sum + (row.hits || []).length, 0);
      if (batchedHits) {
        claudeRows = batched.items;
        used.add('claude');
      } else if (batched?.error) {
        errors.push(batched.error);
      }
    }

    const results = [];
    for (let idx = 0; idx < pooled.length; idx += 1) {
      const { item, extra } = pooled[idx];
      const groups = [];
      const claudeHits = (claudeRows?.[idx]?.hits || []).filter(isUsableHit).map((hit) => ({
        ...hit,
        query: item.query,
        provider: 'claude',
      }));
      if (claudeHits.length) groups.push(claudeHits);
      else if (providers.includes('claude')) {
        const found = await searchClaude(item.query, limit);
        if (found.error && !found.hits.length) errors.push(`${item.query} via claude: ${found.error}`);
        const hits = (found.hits || []).filter(isUsableHit).map((hit) => ({
          ...hit,
          query: item.query,
          provider: 'claude',
        }));
        if (hits.length) {
          used.add('claude');
          groups.push(hits);
        }
      }
      for (const row of extra) {
        if (row.hits.length) {
          used.add(row.provider);
          groups.push(row.hits);
        }
      }
      results.push({
        agentId: item.agentId,
        query: item.query,
        hits: mergeSearchHits(groups, Math.max(limit * Math.max(providers.length, 1), 8)),
      });
    }

    const hitCount = results.reduce((sum, row) => sum + (row.hits || []).length, 0);
    const usedProviders = [...used];
    return {
      items: results,
      meta: {
        attempted: true,
        used: hitCount > 0,
        provider: usedProviders.join(', ') || providers[0] || null,
        providers: usedProviders,
        hitCount,
        queryCount: list.length,
        error: hitCount > 0 ? null : errors[0] || 'no_usable_hits',
      },
    };
  }

  return {
    searchQueries,
    searchOne,
    preferredProvider,
    searchProviderOrder,
    extractHitsFromClaudeMessage,
    extractBraveHits,
    isUsableHit,
    queriesMatch,
    mergeSearchHits,
  };
}
