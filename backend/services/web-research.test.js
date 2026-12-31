import test from 'node:test';
import assert from 'node:assert/strict';
import {
  isUsableHit,
  extractHitsFromClaudeMessage,
  extractBraveHits,
  mergeSearchHits,
} from './web-research.js';

test('rejects DuckDuckGo bot-challenge text as a search hit', () => {
  assert.equal(
    isUsableHit({
      title: 'executive assistant AI agent briefing',
      snippet:
        'DuckDuckGo Unfortunately, bots use DuckDuckGo too. Please complete the following challenge to confirm this search was made by a human.',
      url: 'https://duckduckgo.com/html/?q=test',
    }),
    false
  );
});

test('accepts a normal titled result with URL', () => {
  assert.equal(
    isUsableHit({
      title: 'Claude Shannon - Wikipedia',
      snippet: 'Claude Elwood Shannon was an American mathematician.',
      url: 'https://en.wikipedia.org/wiki/Claude_Shannon',
    }),
    true
  );
});

test('extracts Claude web_search_tool_result hits and citation snippets', () => {
  const hits = extractHitsFromClaudeMessage(
    {
      content: [
        {
          type: 'server_tool_use',
          id: 'srvtoolu_01',
          name: 'web_search',
          input: { query: 'AI travel agent features' },
        },
        {
          type: 'web_search_tool_result',
          tool_use_id: 'srvtoolu_01',
          content: [
            {
              type: 'web_search_result',
              url: 'https://example.com/travel-agent',
              title: 'AI travel concierge features',
              page_age: 'December 2, 2026',
            },
          ],
        },
        {
          type: 'text',
          text: 'Travel agents now watch fares.',
          citations: [
            {
              type: 'web_search_result_location',
              url: 'https://example.com/travel-agent',
              title: 'AI travel concierge features',
              cited_text: 'Modern AI travel agents monitor fare drops and send alerts.',
            },
          ],
        },
      ],
    },
    'AI travel agent features',
    4
  );
  assert.equal(hits.length, 1);
  assert.equal(hits[0].url, 'https://example.com/travel-agent');
  assert.match(hits[0].snippet, /fare drops/);
  assert.equal(hits[0].query, 'AI travel agent features');
});

test('ignores Claude web search error blocks', () => {
  const hits = extractHitsFromClaudeMessage({
    content: [
      {
        type: 'web_search_tool_result',
        tool_use_id: 'srvtoolu_err',
        content: { type: 'web_search_tool_result_error', error_code: 'unavailable' },
      },
    ],
  });
  assert.equal(hits.length, 0);
});

test('extracts Brave web results', () => {
  const hits = extractBraveHits(
    {
      web: {
        results: [
          {
            title: 'Hiring screener agents',
            description: 'Resume scoring against a job description.',
            url: 'https://example.com/hiring',
          },
        ],
      },
    },
    'AI recruiting screener',
    3
  );
  assert.equal(hits.length, 1);
  assert.equal(hits[0].title, 'Hiring screener agents');
});

test('merges hits from several search agents and drops duplicate URLs', () => {
  const hits = mergeSearchHits(
    [
      [{ title: 'Agent fleets', snippet: 'Claude result', url: 'https://example.com/fleets', provider: 'claude' }],
      [
        { title: 'Agent fleets again', snippet: 'Grok result', url: 'https://example.com/fleets', provider: 'xai' },
        { title: 'Market agents', snippet: 'OpenAI result', url: 'https://example.com/market', provider: 'openai' },
      ],
    ],
    8
  );
  assert.equal(hits.length, 2);
  assert.equal(hits[0].provider, 'claude');
  assert.equal(hits[1].url, 'https://example.com/market');
});
