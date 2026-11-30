import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { ApiService } from '../../src/features/chat/api/apiService.ts';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

test('normalizes history, merges adjacent messages and preserves the system prompt', () => {
  const service = new ApiService();
  const result = service._prepareStandardMessages([
    { role: 'system', content: 'ignored' },
    { role: 'user', content: 'first' },
    { role: 'user', content: 'second' },
    { role: 'assistant', content: 'answer' },
  ], { prompt: 'next' }, 'image', 'instructions', 10);
  assert.deepEqual(result, [
    { role: 'system', content: 'instructions' },
    { role: 'user', content: 'first\nsecond', images: null },
    { role: 'assistant', content: 'answer', images: null },
    { role: 'user', content: 'next', images: ['image'] },
  ]);
});

test('keeps only the most recent history before adding the new message', () => {
  const history = Array.from({ length: 12 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: String(i) }));
  const result = new ApiService()._prepareStandardMessages(history, { prompt: 'next' }, null, null, 10);
  assert.equal(result[0].content, '2');
  assert.equal(result.at(-1).content, 'next');
  assert.equal(result.length, 11);
});

test('removes reasoning up to the final closing think tag', () => {
  const service = new ApiService();
  assert.equal(service._processResponseContent('<think>one</think><think>two</think> answer '), 'answer');
  assert.equal(service._processResponseContent('plain response'), 'plain response');
  assert.deepEqual(service._processResponseContent({ value: 1 }), { value: 1 });
});

test('rejects empty requests and invalid modes', async () => {
  const service = new ApiService();
  await assert.rejects(service.sendRequest({}, [], {}), /empty request/);
  await assert.rejects(service.sendRequest({ activeApiMode: 'invalid' }, [], { prompt: 'hello' }), /Invalid API mode/);
  await assert.rejects(service.sendRequest({ activeApiMode: 'local', localApiMode: 'invalid' }, [], { prompt: 'hello' }), /Unsupported local API mode/);
});

test('rejects an unsupported cloud provider without sending a request', async () => {
  let sent = false;
  globalThis.fetch = async () => { sent = true; throw new Error('Unexpected request'); };
  await assert.rejects(new ApiService().sendRequest(
    { activeApiMode: 'cloud', cloudProvider: 'removed-provider' }, [], { prompt: 'hello' },
  ), /Unsupported cloud provider/);
  assert.equal(sent, false);
});

test('routes OpenRouter chat and images through its configured model and key', async () => {
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url: String(url), headers: options.headers, body: JSON.parse(options.body) };
    return { ok: true, json: async () => ({ choices: [{ message: { content: 'OpenRouter answer' } }] }) };
  };
  const answer = await new ApiService().sendRequest(
    { activeApiMode: 'cloud', cloudProvider: 'openrouter', openRouterApiKey: 'test-key', openRouterModelName: 'qwen/qwen3.5-9b' },
    [], { prompt: 'Describe this' }, 'data:image/png;base64,YWJj', 'system',
  );
  assert.equal(answer, 'OpenRouter answer');
  assert.equal(request.url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(request.headers.Authorization, 'Bearer test-key');
  assert.equal(request.body.model, 'qwen/qwen3.5-9b');
  assert.deepEqual(request.body.messages, [
    { role: 'system', content: 'system' },
    { role: 'user', content: [{ type: 'text', text: 'Describe this' }, { type: 'image_url', image_url: { url: 'data:image/png;base64,YWJj' } }] },
  ]);
});

test('rejects a retired local provider without sending a request', async () => {
  let sent = false;
  globalThis.fetch = async () => { sent = true; throw new Error('Unexpected request'); };
  await assert.rejects(new ApiService().sendRequest(
    { activeApiMode: 'local', localApiMode: 'vllm', localApiUrl: 'http://localhost:8000', vllmModelName: 'old-model' }, [], { prompt: 'hello' },
  ), /Unsupported local API mode/);
  assert.equal(sent, false);
});

test('dispatches an image request to Ollama and strips reasoning from the response', async () => {
  let body;
  globalThis.fetch = async (_url, options) => {
    body = JSON.parse(options.body);
    return { ok: true, json: async () => ({ message: { content: '<think>reason</think>result' } }) };
  };
  const answer = await new ApiService().sendRequest(
    { activeApiMode: 'local', localApiMode: 'ollama', localMultimodalModel: 'model' },
    [], { prompt: 'describe' }, 'data:image/png;base64,YWJj', 'system',
  );
  assert.equal(answer, 'result');
  assert.deepEqual(body.messages, [
    { role: 'system', content: 'system' },
    { role: 'user', content: 'describe', images: ['YWJj'] },
  ]);
});
