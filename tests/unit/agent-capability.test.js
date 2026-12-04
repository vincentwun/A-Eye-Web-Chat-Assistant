import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MockLanguageModelV4 } from 'ai/test';

const response = (content, reason) => ({ content, finishReason: { unified: reason, raw: reason },
  usage: { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } }, warnings: [] });

test('stored capability results are scoped to the exact provider and model', async () => {
  const { agentCapabilityKey, isAgentCapabilityVerified } = await import('../../src/features/chat/api/agentCapability.ts').catch(() => ({}));
  assert.equal(typeof agentCapabilityKey, 'function');
  const config = { activeApiMode: 'local', localApiMode: 'ollama', localMultimodalModel: 'qwen3:8b' };
  const key = agentCapabilityKey(config);
  assert.equal(isAgentCapabilityVerified(config, {}), false);
  assert.equal(isAgentCapabilityVerified(config, { [key]: true }), true);
  assert.equal(isAgentCapabilityVerified({ ...config, localMultimodalModel: 'gemma3:4b' }, { [key]: true }), false);
  assert.equal(isAgentCapabilityVerified({ ...config, ollamaApiUrl: 'http://127.0.0.1:2222' }, { [key]: true }), true);
  assert.equal(isAgentCapabilityVerified({ activeApiMode: 'cloud', cloudProvider: 'gemini', cloudApiMethod: 'proxy', cloudModelName: 'example' }, { [key]: true }), false);
  const openRouter = { activeApiMode: 'cloud', cloudProvider: 'openrouter', openRouterModelName: 'qwen/qwen3.5-9b' };
  const openRouterKey = agentCapabilityKey(openRouter);
  assert.match(openRouterKey, /openrouter/);
  assert.equal(isAgentCapabilityVerified(openRouter, { [openRouterKey]: true }), true);
  assert.equal(isAgentCapabilityVerified({ ...openRouter, openRouterModelName: 'google/gemma-4-26b-a4b-it' }, { [openRouterKey]: true }), false);
});

test('capability verification records success only after two sequential tool round trips', async () => {
  const { verifyAgentCapability, agentCapabilityKey, agentCapabilitiesStorageKey } = await import('../../src/features/chat/api/agentCapability.ts');
  assert.equal(typeof verifyAgentCapability, 'function');
  const config = { activeApiMode: 'local', localApiMode: 'ollama', localMultimodalModel: 'qwen3' };
  const model = new MockLanguageModelV4({ doGenerate: [
    response([{ type: 'tool-call', toolCallId: 'one', toolName: 'capability_probe', input: '{"value":"first"}' }], 'tool-calls'),
    response([{ type: 'tool-call', toolCallId: 'two', toolName: 'capability_probe', input: '{"value":"second"}' }], 'tool-calls'),
    response([{ type: 'text', text: 'Done' }], 'stop'),
  ] });
  let saved = {};
  const storage = { get: async () => saved, set: async data => { saved = { ...saved, ...data }; } };
  assert.equal(await verifyAgentCapability(config, storage, model), true);
  assert.equal(saved[agentCapabilitiesStorageKey][agentCapabilityKey(config)], true);
  assert.equal(model.doGenerateCalls.length, 3);
  assert.equal(model.doGenerateCalls[2].prompt.some(item => item.role === 'tool' && item.content[0].toolCallId === 'two'), true);
});

test('a failed capability retest disables a previous success', async () => {
  const { verifyAgentCapability, agentCapabilityKey, agentCapabilitiesStorageKey } = await import('../../src/features/chat/api/agentCapability.ts');
  const config = { activeApiMode: 'local', localApiMode: 'ollama', localMultimodalModel: 'qwen3' };
  const key = agentCapabilityKey(config);
  let saved = { [agentCapabilitiesStorageKey]: { [key]: true } };
  const storage = { get: async () => saved, set: async data => { saved = { ...saved, ...data }; } };
  const model = new MockLanguageModelV4({ doGenerate: response([{ type: 'text', text: 'Done' }], 'stop') });
  assert.equal(await verifyAgentCapability(config, storage, model), false);
  assert.equal(saved[agentCapabilitiesStorageKey][key], false);
});

test('retired Google AI Studio endpoint is not eligible for browser tools', async () => {
  const { agentCapabilityKey } = await import('../../src/features/chat/api/agentCapability.ts');
  assert.equal(agentCapabilityKey({ activeApiMode: 'cloud', cloudProvider: 'gemini', cloudApiMethod: 'direct', cloudModelName: 'example' }), null);
});
