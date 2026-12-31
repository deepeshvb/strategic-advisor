import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bindCloudLlmConfig,
  inferProviderFromModel,
  mergeLlmKeysOnSave,
  resolveChiefOfStaffModels,
  resolveCloudSelection,
  getProviderApiKey,
  CLOUD_PROVIDERS,
} from './cloud-llm.js';

test('infers provider from model id', () => {
  assert.equal(inferProviderFromModel('claude-sonnet-5-5'), 'anthropic');
  assert.equal(inferProviderFromModel('grok-4.7'), 'xai');
  assert.equal(inferProviderFromModel('gpt-6.2-sol'), 'openai');
  assert.equal(inferProviderFromModel('gemini-4-neon'), 'google');
});

test('keeps Claude as the default selection', () => {
  const selected = resolveCloudSelection({});
  assert.equal(selected.provider, 'anthropic');
  assert.equal(selected.model, CLOUD_PROVIDERS.anthropic.defaultModel);
});

test('does not rewrite a Grok model to Claude', () => {
  const selected = resolveCloudSelection({ llm: { cloudProvider: 'xai', cloudModel: 'grok-4.7' } });
  assert.equal(selected.provider, 'xai');
  assert.equal(selected.model, 'grok-4.7');
});

test('retired Claude ids still resolve to the current Sonnet default', () => {
  const selected = resolveCloudSelection({ llm: { cloudModel: 'claude-sonnet-4-5' } });
  assert.equal(selected.provider, 'anthropic');
  assert.equal(selected.model, 'claude-sonnet-5-5');
});

test('explicit provider wins when the saved model belongs to someone else', () => {
  const selected = resolveCloudSelection({ llm: { cloudProvider: 'openai', cloudModel: 'grok-4.7' } });
  assert.equal(selected.provider, 'openai');
  assert.equal(selected.model, CLOUD_PROVIDERS.openai.defaultModel);
});

test('Console-saved provider key overrides env', () => {
  const prev = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = 'env-openai-key';
  bindCloudLlmConfig(() => ({ llm: { keys: { openai: 'console-openai-key' } } }));
  try {
    assert.equal(getProviderApiKey('openai'), 'console-openai-key');
  } finally {
    if (prev == null) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = prev;
    bindCloudLlmConfig(() => ({}));
  }
});

test('masked or blank Console keys keep the previously saved secret', () => {
  const merged = mergeLlmKeysOnSave(
    { keys: { openai: '', anthropic: '••••••••' } },
    { keys: { openai: 'old-openai', anthropic: 'old-claude' } }
  );
  assert.equal(merged.openai, 'old-openai');
  assert.equal(merged.anthropic, 'old-claude');
});

const LLM_ENV_KEYS = [
  'ANTHROPIC_API_KEY',
  'XAI_API_KEY',
  'GROK_API_KEY',
  'OPENAI_API_KEY',
  'GEMINI_API_KEY',
  'GOOGLE_API_KEY',
  'GOOGLE_AI_API_KEY',
];

function withIsolatedLlmEnv(keys, fn) {
  const previous = Object.fromEntries(LLM_ENV_KEYS.map((name) => [name, process.env[name]]));
  for (const name of LLM_ENV_KEYS) delete process.env[name];
  for (const [name, value] of Object.entries(keys)) process.env[name] = value;
  bindCloudLlmConfig(() => ({}));
  try {
    return fn();
  } finally {
    for (const name of LLM_ENV_KEYS) {
      if (previous[name] == null) delete process.env[name];
      else process.env[name] = previous[name];
    }
    bindCloudLlmConfig(() => ({}));
  }
}

test('Chief of Staff uses every maker that has a key, even if an old assignment listed only one', () => {
  withIsolatedLlmEnv({ OPENAI_API_KEY: 'openai-key', XAI_API_KEY: 'xai-key' }, () => {
    const models = resolveChiefOfStaffModels({
      llm: { cloudProvider: 'anthropic', cloudModel: 'claude-sonnet-5-5' },
      chiefOfStaff: {
        modelProviders: ['anthropic'],
        models: { openai: 'gpt-6.2-sol', xai: 'grok-4.7' },
      },
    });
    assert.deepEqual(
      models.map((row) => row.provider),
      ['xai', 'openai']
    );
  });
});

test('Chief of Staff uses a single maker only when that is the only key saved', () => {
  withIsolatedLlmEnv({ XAI_API_KEY: 'xai-key' }, () => {
    const models = resolveChiefOfStaffModels({
      llm: { cloudProvider: 'anthropic', cloudModel: 'claude-sonnet-5-5' },
      chiefOfStaff: { models: { xai: 'grok-4.7' } },
    });
    assert.deepEqual(
      models.map((row) => ({ provider: row.provider, model: row.model })),
      [{ provider: 'xai', model: 'grok-4.7' }]
    );
  });
});
