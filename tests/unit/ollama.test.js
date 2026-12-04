import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { sendOllamaRequest } from '../../src/features/chat/api/ollamaApi.ts';

const originalFetch = globalThis.fetch;
afterEach(() => { globalThis.fetch = originalFetch; });

test('posts model, messages and image to the local Ollama endpoint', async () => {
  let request;
  globalThis.fetch = async (url, options) => {
    request = { url, options };
    return { ok: true, json: async () => ({ message: { content: 'answer' } }) };
  };
  const result = await sendOllamaRequest({ localMultimodalModel: 'test-model' }, [
    { role: 'user', content: 'describe', images: ['abc'] },
  ]);
  assert.equal(result, 'answer');
  assert.equal(request.url, 'http://localhost:11434/api/chat');
  assert.equal(request.options.method, 'POST');
  assert.deepEqual(JSON.parse(request.options.body), {
    model: 'test-model', messages: [{ role: 'user', content: 'describe', images: ['abc'] }], stream: false,
  });
});

test('rejects a missing model before making a request', async () => {
  let called = false;
  globalThis.fetch = async () => { called = true; };
  await assert.rejects(sendOllamaRequest({}, []), /model name is not set/);
  assert.equal(called, false);
});

test('ignores a previously configured Ollama server for ordinary chat', async () => {
  let url;
  globalThis.fetch = async target => { url = target; return { ok: true, json: async () => ({ message: { content: 'ok' } }) }; };
  await sendOllamaRequest({ localMultimodalModel: 'x', ollamaApiUrl: 'http://127.0.0.1:2222' }, [{ role: 'user', content: 'hello' }]);
  assert.equal(url, 'http://localhost:11434/api/chat');
});

test('reports the Ollama HTTP status and error detail to the caller', async () => {
  globalThis.fetch = async () => new Response(JSON.stringify({ error: 'model missing' }), {
    status: 404, statusText: 'Not Found', headers: { 'content-type': 'application/json' },
  });
  await assert.rejects(sendOllamaRequest({ localMultimodalModel: 'x' }, []), error => {
    assert.equal(error.status_code, 404);
    assert.match(error.message, /model missing/);
    return true;
  });
});

for (const [body, expected] of [
  [{ response: 'legacy response' }, 'legacy response'],
  [{ error: 'bad model' }, 'Ollama API Error: bad model'],
  [{}, 'Error: Could not parse Ollama response.'],
]) {
  test(`handles Ollama response: ${expected}`, async () => {
    globalThis.fetch = async () => ({ ok: true, json: async () => body });
    assert.equal(await sendOllamaRequest({ localMultimodalModel: 'x' }, []), expected);
  });
}
