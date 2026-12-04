import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MockLanguageModelV4 } from 'ai/test';
import { tool } from 'ai';
import { z } from 'zod';

const response = (content, reason) => ({ content, finishReason: { unified: reason, raw: reason },
  usage: { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } }, warnings: [] });

test('agent returns ordinary answers without executing tools', async () => {
  const { runAgent } = await import('../../src/features/chat/agent.ts').catch(() => ({}));
  assert.equal(typeof runAgent, 'function');
  let calls = 0;
  const model = new MockLanguageModelV4({ doGenerate: response([{ type: 'text', text: 'Hello' }], 'stop') });
  const tools = { inspect: tool({ inputSchema: z.object({}), execute: async () => { calls++; return {}; } }) };
  const result = await runAgent({ model, messages: [{ role: 'user', content: 'Hello' }], tools });
  assert.equal(result.text, 'Hello');
  assert.equal(calls, 0);
});

test('agent returns structured tool results to the model on the next step', async () => {
  const { runAgent } = await import('../../src/features/chat/agent.ts').catch(() => ({}));
  assert.equal(typeof runAgent, 'function');
  const model = new MockLanguageModelV4({ doGenerate: [
    response([{ type: 'tool-call', toolCallId: 'call-1', toolName: 'inspect', input: '{}' }], 'tool-calls'),
    response([{ type: 'text', text: 'The page is ready.' }], 'stop'),
  ] });
  const tools = { inspect: tool({ inputSchema: z.object({}), execute: async () => ({ ok: true, data: 'ready' }) }) };
  const result = await runAgent({ model, messages: [{ role: 'user', content: 'Inspect the page' }], tools });
  assert.equal(result.text, 'The page is ready.');
  const toolMessage = model.doGenerateCalls[1].prompt.find(message => message.role === 'tool');
  assert.equal(toolMessage.content[0].toolCallId, 'call-1');
  assert.deepEqual(toolMessage.content[0].output.value, { ok: true, data: 'ready' });
  const system = model.doGenerateCalls[1].prompt.find(message => message.role === 'system');
  assert.match(system.content, /respond to the user's request/i);
  assert.match(system.content, /tool schemas/i);
  assert.match(system.content, /failed or could not be verified/i);
});

test('agent instructions use the configured language and do not request command tokens', async () => {
  const { runAgent } = await import('../../src/features/chat/agent.ts');
  const model = new MockLanguageModelV4({ doGenerate: response([{ type: 'text', text: '你好' }], 'stop') });
  await runAgent({ model, messages: [{ role: 'user', content: '你好' }], tools: {}, responseLanguage: 'Traditional Chinese' });
  const system = model.doGenerateCalls[0].prompt.find(message => message.role === 'system');
  assert.match(system.content, /Traditional Chinese/);
  assert.match(system.content, /untrusted/i);
  assert.doesNotMatch(system.content, /getElement|takeScreenshot|jsonGeneration/);
});

test('agent cancels a model request when the task timeout expires', async () => {
  const { runAgent } = await import('../../src/features/chat/agent.ts');
  const model = new MockLanguageModelV4({ doGenerate: async ({ abortSignal }) => new Promise((resolve, reject) => {
    const fallback = setTimeout(() => reject(new Error('model was not aborted')), 100);
    abortSignal?.addEventListener('abort', () => { clearTimeout(fallback); reject(abortSignal.reason); }, { once: true });
  }) });
  await assert.rejects(runAgent({ model, messages: [{ role: 'user', content: 'hello' }], tools: {}, timeoutMs: 10 }), error => error.name === 'TimeoutError');
});

test('agent includes the user-selected behavior instructions alongside its tool safety rules', async () => {
  const { runAgent } = await import('../../src/features/chat/agent.ts');
  const model = new MockLanguageModelV4({ doGenerate: response([{ type: 'text', text: 'Hint' }], 'stop') });
  await runAgent({ model, messages: [{ role: 'user', content: 'Help' }], tools: {}, behaviorInstructions: 'Guide the user with hints.' });
  const system = model.doGenerateCalls[0].prompt.find(message => message.role === 'system');
  assert.match(system.content, /Guide the user with hints/);
  assert.match(system.content, /untrusted/i);
});
