import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MockLanguageModelV4 } from 'ai/test';
import { runAgent } from '../../src/features/chat/agent.ts';

test('navigation tool forwards a valid HTTP URL and returns the executor result', async () => {
  const { createBrowserTools } = await import('../../src/features/browser-agent/browserTools.ts').catch(() => ({}));
  assert.equal(typeof createBrowserTools, 'function');
  let destination;
  const tools = createBrowserTools({ navigate: async url => { destination = url; return { ok: true, data: { url } }; } });
  const result = await tools.browser_navigate.execute({ url: 'https://example.com/path' }, {});
  assert.equal(destination, 'https://example.com/path');
  assert.deepEqual(result, { ok: true, data: { url: 'https://example.com/path' } });
});

test('navigation tool rejects unsafe or malformed URLs without executing', async () => {
  const { createBrowserTools } = await import('../../src/features/browser-agent/browserTools.ts').catch(() => ({}));
  assert.equal(typeof createBrowserTools, 'function');
  let calls = 0;
  const tools = createBrowserTools({ navigate: async () => { calls++; return { ok: true, data: {} }; } });
  for (const url of ['javascript:alert(1)', 'chrome://settings', 'https://user:pass@example.com', 'not a url', '']) {
    const result = await tools.browser_navigate.execute({ url }, {});
    assert.equal(result.ok, false);
  }
  assert.equal(calls, 0);
});

test('navigation tool reports execution failure without leaking details', async () => {
  const { createBrowserTools } = await import('../../src/features/browser-agent/browserTools.ts').catch(() => ({}));
  assert.equal(typeof createBrowserTools, 'function');
  const tools = createBrowserTools({ navigate: async () => { throw new Error('sensitive internal detail'); } });
  const result = await tools.browser_navigate.execute({ url: 'https://example.com' }, {});
  assert.equal(result.ok, false);
  assert.doesNotMatch(JSON.stringify(result), /sensitive internal detail/);
});

test('agent returns the navigation result to the model as a tool result', async () => {
  const { createBrowserTools } = await import('../../src/features/browser-agent/browserTools.ts').catch(() => ({}));
  assert.equal(typeof createBrowserTools, 'function');
  const usage = { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } };
  const model = new MockLanguageModelV4({ doGenerate: [
    { content: [{ type: 'tool-call', toolCallId: 'nav-1', toolName: 'browser_navigate', input: '{"url":"https://example.com/"}' }], finishReason: { unified: 'tool-calls', raw: 'tool-calls' }, usage, warnings: [] },
    { content: [{ type: 'text', text: 'Opened.' }], finishReason: { unified: 'stop', raw: 'stop' }, usage, warnings: [] },
  ] });
  const tools = createBrowserTools({ navigate: async url => ({ ok: true, data: { url } }) });
  const result = await runAgent({ model, messages: [{ role: 'user', content: 'Open example.com' }], tools });
  assert.equal(result.text, 'Opened.');
  const toolMessage = model.doGenerateCalls[1].prompt.find(message => message.role === 'tool');
  assert.deepEqual(toolMessage.content[0].output.value, { ok: true, data: { url: 'https://example.com/' } });
});

test('navigation calls are serialized and stop at the task budget', async () => {
  const { createBrowserTools } = await import('../../src/features/browser-agent/browserTools.ts');
  const events = [];
  const tools = createBrowserTools({ navigate: async url => {
    events.push(`start ${url}`);
    await new Promise(resolve => setTimeout(resolve, 5));
    events.push(`end ${url}`);
    return { ok: true, data: { url } };
  } }, { limit: 2 });
  const first = tools.browser_navigate.execute({ url: 'https://example.com/one' }, {});
  const second = tools.browser_navigate.execute({ url: 'https://example.com/two' }, {});
  const third = tools.browser_navigate.execute({ url: 'https://example.com/three' }, {});
  const results = await Promise.all([first, second, third]);
  assert.deepEqual(events, ['start https://example.com/one', 'end https://example.com/one', 'start https://example.com/two', 'end https://example.com/two']);
  assert.equal(results[2].ok, false);
  assert.equal(results[2].code, 'BUDGET_EXHAUSTED');
});

test('invalid navigation attempts also consume the task budget', async () => {
  const { createBrowserTools } = await import('../../src/features/browser-agent/browserTools.ts');
  let calls = 0;
  const tools = createBrowserTools({ navigate: async url => { calls++; return { ok: true, data: { url } }; } }, { limit: 1 });
  assert.equal((await tools.browser_navigate.execute({ url: 'javascript:alert(1)' }, {})).code, 'INVALID_URL');
  assert.equal((await tools.browser_navigate.execute({ url: 'https://example.com/' }, {})).code, 'BUDGET_EXHAUSTED');
  assert.equal(calls, 0);
});

test('page tools return bounded results from the authorized executor', async () => {
  const { createBrowserTools } = await import('../../src/features/browser-agent/browserTools.ts');
  const tools = createBrowserTools({
    navigate: async url => ({ ok: true, data: { url } }),
    snapshot: async () => ({ ok: true, data: { title: 'Page', elements: [{ ref: 'ref-1', role: 'button', name: 'Search' }] } }),
    readPage: async () => ({ ok: true, data: { title: 'Page', text: 'Readable page text' } }),
  });
  assert.deepEqual(await tools.browser_snapshot.execute({}, {}), { ok: true, data: { title: 'Page', elements: [{ ref: 'ref-1', role: 'button', name: 'Search' }] } });
  assert.deepEqual(await tools.browser_read_page.execute({}, {}), { ok: true, data: { title: 'Page', text: 'Readable page text' } });
});

test('page tools reject unexpected snapshot fields and oversized page content', async () => {
  const { createBrowserTools } = await import('../../src/features/browser-agent/browserTools.ts');
  const tools = createBrowserTools({
    navigate: async url => ({ ok: true, data: { url } }),
    snapshot: async () => ({ ok: true, data: { title: 'Page', elements: [{ ref: 'ref-1', role: 'textbox', name: 'User', value: 'secret' }] } }),
    readPage: async () => ({ ok: true, data: { title: 'Page', text: 'x'.repeat(12001) } }),
  });
  const snapshot = await tools.browser_snapshot.execute({}, {});
  assert.equal(snapshot.ok, false);
  assert.doesNotMatch(JSON.stringify(snapshot), /secret/);
  assert.equal((await tools.browser_read_page.execute({}, {})).ok, false);
});

test('interaction tools use element references and share the browser operation queue', async () => {
  const { createBrowserTools } = await import('../../src/features/browser-agent/browserTools.ts');
  const operations = [];
  const tools = createBrowserTools({
    navigate: async url => ({ ok: true, data: { url } }),
    click: async ref => { operations.push(['click', ref]); return { ok: true, data: { dispatched: true } }; },
    type: async (ref, text) => { operations.push(['type', ref, text]); return { ok: true, data: { dispatched: true } }; },
    pressKey: async (key, ref) => { operations.push(['key', key, ref]); return { ok: true, data: { dispatched: true } }; },
  });
  assert.equal((await tools.browser_click.execute({ ref: 'ref-1' }, {})).ok, true);
  assert.equal((await tools.browser_type.execute({ ref: 'ref-2', text: 'hello' }, {})).ok, true);
  assert.equal((await tools.browser_press_key.execute({ key: 'Tab', ref: 'ref-2' }, {})).ok, true);
  assert.deepEqual(operations, [['click', 'ref-1'], ['type', 'ref-2', 'hello'], ['key', 'Tab', 'ref-2']]);
});

test('interaction tools reject invalid input and potentially submitting keys', async () => {
  const { createBrowserTools } = await import('../../src/features/browser-agent/browserTools.ts');
  let calls = 0;
  const operation = async () => { calls++; return { ok: true, data: { dispatched: true } }; };
  const tools = createBrowserTools({ navigate: async url => ({ ok: true, data: { url } }), click: operation, type: operation, pressKey: operation });
  assert.equal((await tools.browser_click.execute({ ref: '' }, {})).ok, false);
  assert.equal((await tools.browser_type.execute({ ref: 'ref-1', text: 'x'.repeat(10001) }, {})).ok, false);
  assert.equal((await tools.browser_press_key.execute({ key: 'Enter', ref: 'ref-1' }, {})).ok, false);
  assert.equal(calls, 0);
});
