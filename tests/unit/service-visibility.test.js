import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cloudVisibility, localVisibility } from '../../src/features/settings/serviceVisibility.ts';

test('cloud service shows only its configuration fields', () => {
  assert.deepEqual(cloudVisibility('gateway'), { gateway: true, geminiModel: true, openRouter: false, cloudflare: false });
  assert.deepEqual(cloudVisibility('mistral'), { gateway: false, geminiModel: false, openRouter: false, cloudflare: false });
  assert.deepEqual(cloudVisibility('cloudflare'), { gateway: false, geminiModel: false, openRouter: false, cloudflare: true });
  assert.deepEqual(cloudVisibility('openrouter'), { gateway: false, geminiModel: false, openRouter: true, cloudflare: false });
});

test('local service shows its model and URL fields', () => {
  assert.deepEqual(localVisibility('ollama'), { ollama: true, lmstudio: false });
  assert.deepEqual(localVisibility('lmstudio'), { ollama: false, lmstudio: true });
  assert.deepEqual(localVisibility('vllm'), { ollama: false, lmstudio: false });
  assert.deepEqual(localVisibility('gemini-nano'), { ollama: false, lmstudio: false });
});
