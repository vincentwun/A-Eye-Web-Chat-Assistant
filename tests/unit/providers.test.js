import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { sendGeminiRequest } from '../../src/features/chat/api/geminiApi.ts';
import { sendGeminiNanoRequest } from '../../src/features/chat/api/geminiNanoApi.ts';

const originalFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = originalFetch;
  delete globalThis.chrome;
  delete globalThis.ai;
  delete globalThis.LanguageModel;
});

function fetchReply(body, options = {}) {
  const requests = [];
  globalThis.fetch = async (url, init) => {
    if (url instanceof Request) {
      requests.push({ url: url.url, headers: Object.fromEntries(url.headers), body: await url.clone().json() });
    } else {
      requests.push({ url, ...init, body: JSON.parse(init.body) });
    }
    const status = options.status ?? (options.ok === false ? 500 : 200);
    const response = new Response(JSON.stringify(body), { status, statusText: options.statusText, headers: { 'content-type': 'application/json' } });
    if (options.text) response.text = options.text;
    return response;
  };
  return requests;
}

const geminiMessages = [
  { role: 'system', content: 'instructions' },
  { role: 'user', content: 'describe', images: ['abc'] },
];
const geminiResult = { candidates: [{ content: { parts: [{ text: 'hello' }, { text: ' world' }] } }] };
for (const method of ['direct', 'proxy']) {
  test(`Gemini ${method} sends expected auth, model, text and image`, async () => {
    const requests = fetchReply(geminiResult);
    const config = { cloudApiMethod: method, cloudModelName: 'gemini-2.5-flash', cloudApiKey: 'fake', cloudProxyUrl: 'https://proxy.invalid', gcpApiKey: 'proxy-key' };
    assert.equal(await sendGeminiRequest(config, geminiMessages, 'image/webp'), 'hello world');
    const request = requests[0];
    if (method === 'direct') {
      assert.match(request.url, /\/v1beta\/models\/gemini-2\.5-flash:generateContent/);
      assert.equal(request.headers.get('x-goog-api-key'), 'fake');
      assert.deepEqual(request.body.contents[0].parts[1], { inlineData: { mimeType: 'image/webp', data: 'abc' } });
      assert.deepEqual(request.body.tools, [{ urlContext: {} }, { googleSearch: {} }]);
      assert.equal(request.body.generationConfig.thinkingConfig.thinkingBudget, -1);
    }
    else {
      assert.equal(request.url, config.cloudProxyUrl);
      assert.equal(request.headers['x-api-key'], 'proxy-key');
      assert.equal(request.headers['X-Model-Name'], config.cloudModelName);
      assert.deepEqual(request.body.contents[0].parts[1], { inline_data: { mime_type: 'image/webp', data: 'abc' } });
      assert.equal(request.body.generationConfig.thinkingConfig.thinkingBudget, -1);
    }
    if (method === 'proxy') assert.deepEqual(request.body.systemInstruction, { parts: [{ text: 'instructions' }] });
    else assert.deepEqual(request.body.systemInstruction, { parts: [{ text: 'instructions' }] });
  });
}
test('Gemini validates configuration and reports blocked responses and HTTP errors', async () => {
  await assert.rejects(sendGeminiRequest({}, geminiMessages), /model name/);
  await assert.rejects(sendGeminiRequest({ cloudModelName: 'x' }, geminiMessages), /API Key/);
  fetchReply({ promptFeedback: { blockReason: 'SAFETY' } });
  assert.match(await sendGeminiRequest({ cloudModelName: 'x', cloudApiKey: 'fake' }, geminiMessages), /blocked.*SAFETY/);
  fetchReply({ error: { message: 'quota' } }, { ok: false, status: 429, statusText: 'Too Many Requests' });
  await assert.rejects(sendGeminiRequest({ cloudModelName: 'x', cloudApiKey: 'fake' }, geminiMessages), /429.*quota/);
});

for (const method of ['direct', 'proxy']) {
  for (const model of ['gemma-4-26b-a4b-it', 'gemma-4-31b-it']) {
    test(`${model} ${method} omits unsupported tools`, async () => {
      const requests = fetchReply(geminiResult);
      const config = { cloudApiMethod: method, cloudModelName: model, cloudApiKey: 'fake', cloudProxyUrl: 'https://proxy.invalid', gcpApiKey: 'proxy-key' };
      assert.equal(await sendGeminiRequest(config, geminiMessages, 'image/webp'), 'hello world');
      assert.equal(requests[0].body.tools, undefined);
      const parts = requests[0].body.contents[0].parts;
      assert.ok(parts.some(part => part.inlineData || part.inline_data));
    });
  }
}


test('Gemini Nano uses an available direct session and destroys it', async () => {
  let destroyed = false;
  let received;
  globalThis.LanguageModel = { create: async () => ({ prompt: async payload => { received = payload; return 'answer'; }, destroy: () => { destroyed = true; } }) };
  assert.equal(await sendGeminiNanoRequest({}, [{ role: 'user', content: 'hello' }]), 'answer');
  assert.deepEqual(received, [{ role: 'user', content: [{ type: 'text', value: 'hello' }] }]);
  assert.equal(destroyed, true);
});
test('Gemini Nano falls back to active page and maps unavailable responses', async () => {
  globalThis.chrome = { tabs: { query: async () => [{ id: 12, url: 'https://example.invalid' }] }, scripting: { executeScript: async () => [{ result: { error: 'unavailable:after-download' } }] } };
  await assert.rejects(sendGeminiNanoRequest({}, [{ role: 'user', content: 'hello' }]), /downloading/);
  chrome.tabs.query = async () => [{ id: 12, url: 'chrome://settings' }];
  await assert.rejects(sendGeminiNanoRequest({}, [{ role: 'user', content: 'hello' }]), /No suitable page/);
});
