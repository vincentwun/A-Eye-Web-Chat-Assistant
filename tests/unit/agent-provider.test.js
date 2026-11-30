import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateText } from 'ai';
import { runAgent } from '../../src/features/chat/agent.ts';
import { createBrowserTools } from '../../src/features/browser-agent/browserTools.ts';

test('agent provider factory uses the selected provider and configured model', async () => {
  const { createAgentModel } = await import('../../src/features/chat/api/agentProvider.ts').catch(() => ({}));
  assert.equal(typeof createAgentModel, 'function');
  const configs = [
    [{ activeApiMode: 'cloud', cloudProvider: 'gemini', cloudApiMethod: 'direct', cloudApiKey: 'key', cloudModelName: 'gemini-custom' }, 'gemini-custom', 'google'],
    [{ activeApiMode: 'cloud', cloudProvider: 'openrouter', openRouterApiKey: 'key', openRouterModelName: 'qwen/qwen3.5-9b' }, 'qwen/qwen3.5-9b', 'openrouter'],
    [{ activeApiMode: 'local', localApiMode: 'ollama', localMultimodalModel: 'qwen-custom' }, 'qwen-custom', 'ollama'],
  ];
  for (const [config, id, provider] of configs) {
    const model = createAgentModel(config);
    assert.equal(model.modelId, id);
    assert.match(model.provider, new RegExp(provider));
  }
});

test('legacy Mistral settings remain unsupported by the agent provider', async () => {
  const { createAgentModel } = await import('../../src/features/chat/api/agentProvider.ts');
  assert.throws(() => createAgentModel({ activeApiMode: 'cloud', cloudProvider: 'mistral', mistralApiKey: 'key', mistralModelName: 'legacy-model' }), /unsupported/i);
});

test('agent provider factory rejects missing credentials and unsupported proxy or provider', async () => {
  const { createAgentModel } = await import('../../src/features/chat/api/agentProvider.ts').catch(() => ({}));
  assert.equal(typeof createAgentModel, 'function');
  assert.throws(() => createAgentModel({ activeApiMode: 'cloud', cloudProvider: 'gemini', cloudModelName: 'model' }), /key/i);
  assert.throws(() => createAgentModel({ activeApiMode: 'cloud', cloudProvider: 'gemini', cloudApiMethod: 'proxy', cloudModelName: 'model', cloudApiKey: 'key' }), /unsupported/i);
  assert.throws(() => createAgentModel({ activeApiMode: 'local', localApiMode: 'vllm' }), /unsupported/i);
  assert.throws(() => createAgentModel({ activeApiMode: 'cloud', cloudProvider: 'openrouter', openRouterModelName: 'model' }), /key/i);
  assert.throws(() => createAgentModel({ activeApiMode: 'cloud', cloudProvider: 'openrouter', openRouterApiKey: 'key' }), /model/i);
});

test('Ollama agent sends requests to its existing local endpoint without duplicating v1', async () => {
  const { createAgentModel } = await import('../../src/features/chat/api/agentProvider.ts').catch(() => ({}));
  assert.equal(typeof createAgentModel, 'function');
  let destination;
  const fetch = async (url) => {
    destination = String(url);
    return Response.json({ id: 'id', object: 'chat.completion', created: 1, model: 'qwen', choices: [{ index: 0, message: { role: 'assistant', content: 'hello' }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } });
  };
  const model = createAgentModel({ activeApiMode: 'local', localApiMode: 'ollama', localMultimodalModel: 'qwen' }, fetch);
  const result = await generateText({ model, prompt: 'hello' });
  assert.equal(result.text, 'hello');
  assert.equal(destination, 'http://localhost:11434/v1/chat/completions');
});

test('Ollama agent uses the configured server and does not append v1 twice', async () => {
  const { createAgentModel } = await import('../../src/features/chat/api/agentProvider.ts');
  let destination;
  const fetch = async url => {
    destination = String(url);
    return Response.json({ id: 'id', object: 'chat.completion', created: 1, model: 'qwen', choices: [{ index: 0, message: { role: 'assistant', content: 'hello' }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } });
  };
  const model = createAgentModel({ activeApiMode: 'local', localApiMode: 'ollama', localMultimodalModel: 'qwen', ollamaApiUrl: 'http://127.0.0.1:2222/v1/' }, fetch);
  await generateText({ model, prompt: 'hello' });
  assert.equal(destination, 'http://127.0.0.1:2222/v1/chat/completions');
});

test('Ollama-compatible transport preserves tool calls and results through the agent', async () => {
  const { createAgentModel } = await import('../../src/features/chat/api/agentProvider.ts');
  const requests = [];
  const fetch = async (url, init) => {
    requests.push(JSON.parse(init.body));
    const message = requests.length === 1
      ? { role: 'assistant', content: null, tool_calls: [{ id: 'nav-id', type: 'function', function: { name: 'browser_navigate', arguments: '{"url":"https://example.com/"}' } }] }
      : { role: 'assistant', content: 'Opened.' };
    return Response.json({ id: 'id', object: 'chat.completion', created: 1, model: 'qwen', choices: [{ index: 0, message, finish_reason: requests.length === 1 ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } });
  };
  const model = createAgentModel({ activeApiMode: 'local', localApiMode: 'ollama', localMultimodalModel: 'qwen' }, fetch);
  const tools = createBrowserTools({ navigate: async url => ({ ok: true, data: { url } }) });
  const result = await runAgent({ model, messages: [{ role: 'user', content: 'Open example.com' }], tools });
  assert.equal(result.text, 'Opened.');
  assert.equal(requests[0].tools[0].function.name, 'browser_navigate');
  const returned = requests[1].messages.find(message => message.role === 'tool');
  assert.equal(returned.tool_call_id, 'nav-id');
  assert.deepEqual(JSON.parse(returned.content), { ok: true, data: { url: 'https://example.com/' } });
});

test('OpenRouter transport preserves tool calls and results through the agent', async () => {
  const { createAgentModel } = await import('../../src/features/chat/api/agentProvider.ts');
  const requests = [];
  const fetch = async (url, init) => {
    requests.push({ url: String(url), body: JSON.parse(init.body) });
    const message = requests.length === 1
      ? { role: 'assistant', content: null, tool_calls: [{ id: 'nav-id', type: 'function', function: { name: 'browser_navigate', arguments: '{"url":"https://example.com/"}' } }] }
      : { role: 'assistant', content: 'Opened.' };
    return Response.json({ id: 'id', object: 'chat.completion', created: 1, model: 'qwen/qwen3.5-9b', choices: [{ index: 0, message, finish_reason: requests.length === 1 ? 'tool_calls' : 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } });
  };
  const model = createAgentModel({ activeApiMode: 'cloud', cloudProvider: 'openrouter', openRouterApiKey: 'key', openRouterModelName: 'qwen/qwen3.5-9b' }, fetch);
  const tools = createBrowserTools({ navigate: async url => ({ ok: true, data: { url } }) });
  const result = await runAgent({ model, messages: [{ role: 'user', content: 'Open example.com' }], tools });
  assert.equal(result.text, 'Opened.');
  assert.equal(requests[0].url, 'https://openrouter.ai/api/v1/chat/completions');
  assert.equal(requests[0].body.model, 'qwen/qwen3.5-9b');
  assert.equal(requests[0].body.tools[0].function.name, 'browser_navigate');
  const returned = requests[1].body.messages.find(message => message.role === 'tool');
  assert.equal(returned.tool_call_id, 'nav-id');
  assert.deepEqual(JSON.parse(returned.content), { ok: true, data: { url: 'https://example.com/' } });
});

test('gemini transport preserves tool calls and results through the agent', async () => {
    const { createAgentModel } = await import('../../src/features/chat/api/agentProvider.ts');
    const requests = [];
    const fetch = async (url, init) => {
      requests.push(JSON.parse(init.body));
      const part = requests.length === 1
        ? { functionCall: { id: 'nav-id', name: 'browser_navigate', args: { url: 'https://example.com/' } } }
        : { text: 'Opened.' };
      return Response.json({ candidates: [{ content: { role: 'model', parts: [part] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 } });
    };
    const config = { activeApiMode: 'cloud', cloudProvider: 'gemini', cloudApiMethod: 'direct', cloudModelName: 'model', cloudApiKey: 'key' };
    const model = createAgentModel(config, fetch);
    const tools = createBrowserTools({ navigate: async url => ({ ok: true, data: { url } }) });
    const result = await runAgent({ model, messages: [{ role: 'user', content: 'Open example.com' }], tools });
    assert.equal(result.text, 'Opened.');
    const parts = requests[1].contents.flatMap(content => content.parts);
    const toolResult = parts.find(part => part.functionResponse)?.functionResponse;
    assert.equal(toolResult.name, 'browser_navigate');
    assert.deepEqual(toolResult.response.content, { ok: true, data: { url: 'https://example.com/' } });
  });

for (const modelId of ['gemma-4-26b-a4b-it', 'gemma-4-31b-it']) {
  test(`${modelId} sends browser tool results back through the Gemini transport`, async () => {
    const { createAgentModel } = await import('../../src/features/chat/api/agentProvider.ts');
    const requests = [];
    const replies = [
      { functionCall: { name: 'browser_navigate', args: { url: 'https://example.com/' } } },
      { functionCall: { name: 'browser_snapshot', args: {} } },
      { text: 'The page is open.' },
    ];
    const fetch = async (url, init) => {
      requests.push({ url: String(url), body: JSON.parse(init.body) });
      return Response.json({ candidates: [{ content: { role: 'model', parts: [replies[requests.length - 1]] }, finishReason: 'STOP' }], usageMetadata: { promptTokenCount: 1, candidatesTokenCount: 1, totalTokenCount: 2 } });
    };
    const model = createAgentModel({ activeApiMode: 'cloud', cloudProvider: 'gemini', cloudModelName: modelId, cloudApiKey: 'test-key' }, fetch);
    const tools = createBrowserTools({
      navigate: async url => ({ ok: true, data: { url } }),
      snapshot: async () => ({ ok: true, data: { title: 'Example', elements: [] } }),
    });
    const result = await runAgent({ model, messages: [{ role: 'user', content: 'Open example.com and inspect it.' }], tools });
    assert.equal(result.text, 'The page is open.');
    assert.equal(requests.length, 3);
    assert.ok(requests.every(request => request.url.includes(`/models/${modelId}:generateContent`)));
    const returned = requests[2].body.contents.flatMap(content => content.parts).filter(part => part.functionResponse).map(part => part.functionResponse);
    assert.deepEqual(returned.map(item => item.name), ['browser_navigate', 'browser_snapshot']);
    assert.deepEqual(returned[1].response.content, { ok: true, data: { title: 'Example', elements: [] } });
  });
}
