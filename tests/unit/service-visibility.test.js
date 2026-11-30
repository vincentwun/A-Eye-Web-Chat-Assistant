import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cloudVisibility, localVisibility } from '../../src/features/settings/serviceVisibility.ts';

test('cloud service shows only its configuration fields', () => {
  assert.deepEqual(cloudVisibility('gemini'), { gateway: false, geminiKey: true, geminiModel: true, openRouter: false });
  assert.deepEqual(cloudVisibility('gateway'), { gateway: true, geminiKey: false, geminiModel: true, openRouter: false });
  assert.deepEqual(cloudVisibility('mistral'), { gateway: false, geminiKey: false, geminiModel: false, openRouter: false });
  assert.deepEqual(cloudVisibility('openrouter'), { gateway: false, geminiKey: false, geminiModel: false, openRouter: true });
});

test('local service shows its model and URL fields', () => {
  assert.deepEqual(localVisibility('ollama'), { ollama: true, lmstudio: false });
  assert.deepEqual(localVisibility('lmstudio'), { ollama: false, lmstudio: true });
  assert.deepEqual(localVisibility('vllm'), { ollama: false, lmstudio: false });
  assert.deepEqual(localVisibility('gemini-nano'), { ollama: false, lmstudio: false });
});
