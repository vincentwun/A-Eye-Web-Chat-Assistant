import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MockLanguageModelV4 } from 'ai/test';

const response = (content, reason) => ({ content, finishReason: { unified: reason, raw: reason },
  usage: { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } }, warnings: [] });

test('a task that reaches the step limit without an answer reports an incomplete outcome', async () => {
  const { createAgentSession } = await import('../../src/features/chat/agentSession.ts');
  const model = new MockLanguageModelV4({ doGenerate: Array.from({ length: 10 }, (_, i) =>
    response([{ type: 'tool-call', toolCallId: `call-${i}`, toolName: 'browser_snapshot', input: '{}' }], 'tool-calls')) });
  const session = createAgentSession({ model, createExecutor: async () => ({
    navigate: async () => ({ ok: false, code: 'DISABLED', message: 'Unavailable', retryable: false }),
    snapshot: async () => ({ ok: true, data: { title: 'Page', elements: [] } }),
    close: async () => {},
  }) });
  assert.match(await session.send('Inspect'), /incomplete|could not complete/i);
});

test('the shared agent retains tool-call and result messages across conversation turns', async () => {
  const { createAgentSession } = await import('../../src/features/chat/agentSession.ts').catch(() => ({}));
  assert.equal(typeof createAgentSession, 'function');
  const model = new MockLanguageModelV4({ doGenerate: [
    response([{ type: 'tool-call', toolCallId: 'call-1', toolName: 'browser_snapshot', input: '{}' }], 'tool-calls'),
    response([{ type: 'text', text: 'Ready' }], 'stop'),
    response([{ type: 'text', text: 'Still ready' }], 'stop'),
  ] });
  let closed = 0;
  const session = createAgentSession({ model, createExecutor: async () => ({
    navigate: async () => ({ ok: false, code: 'DISABLED', message: 'Unavailable', retryable: false }),
    snapshot: async () => ({ ok: true, data: { title: 'Page', elements: [] } }),
    close: async () => { closed++; },
  }) });
  assert.equal(await session.send('Inspect'), 'Ready');
  assert.equal(await session.send('What did you see?'), 'Still ready');
  const prompt = model.doGenerateCalls[2].prompt;
  assert.equal(prompt.filter(message => message.role === 'user').length, 2);
  assert.ok(prompt.some(message => message.role === 'tool' && message.content.some(item => item.toolCallId === 'call-1')));
  assert.equal(closed, 2);
});

test('clearing an active session aborts it and does not keep its pending conversation', async () => {
  const { createAgentSession } = await import('../../src/features/chat/agentSession.ts');
  let started;
  const waiting = new Promise(resolve => { started = resolve; });
  let calls = 0;
  const model = new MockLanguageModelV4({ doGenerate: async ({ abortSignal }) => {
    if (calls++ > 0) return response([{ type: 'text', text: 'Fresh' }], 'stop');
    return new Promise((_, reject) => {
      started();
      abortSignal.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')), { once: true });
    });
  } });
  const session = createAgentSession({ model, createExecutor: async () => ({
    navigate: async () => ({ ok: false, code: 'DISABLED', message: 'Unavailable', retryable: false }),
    close: async () => {},
  }) });
  const pending = session.send('Old request');
  await waiting;
  session.clear();
  await assert.rejects(pending);
  assert.equal(await session.send('New request'), 'Fresh');
  assert.equal(model.doGenerateCalls[1].prompt.filter(message => message.role === 'user').length, 1);
});

test('a multi-step agent task uses the shared registry and bound dispatcher', async () => {
  const { createAgentSession } = await import('../../src/features/chat/agentSession.ts');
  const { createAgentBrowserExecutor } = await import('../../src/features/chat/agentBrowserExecutor.ts');
  const { createAgentDispatcher } = await import('../../src/background/agentDispatcher.ts');
  const model = new MockLanguageModelV4({ doGenerate: [
    response([{ type: 'tool-call', toolCallId: 'one', toolName: 'browser_snapshot', input: '{}' }], 'tool-calls'),
    response([{ type: 'tool-call', toolCallId: 'two', toolName: 'browser_click', input: '{"ref":"ref-1"}' }], 'tool-calls'),
    response([{ type: 'tool-call', toolCallId: 'three', toolName: 'browser_snapshot', input: '{}' }], 'tool-calls'),
    response([{ type: 'text', text: 'The page changed.' }], 'stop'),
  ] });
  const targets = [];
  const tabs = { get: async id => ({ id, url: 'https://example.com/', status: 'complete' }), update: async () => {} };
  const scripting = { executeScript: async request => {
    targets.push(request.target);
    return [{ frameId: 0, documentId: 'doc', result: targets.length === 2
      ? { ok: true, data: { dispatched: true } }
      : { title: targets.length === 1 ? 'Before' : 'After', elements: [{ ref: 'ref-1', role: 'button', name: 'Next' }] } }];
  } };
  const dispatch = createAgentDispatcher({ extensionId: 'ext', sidePanelUrl: 'panel', tabs, scripting });
  const session = createAgentSession({ model, createExecutor: async signal => createAgentBrowserExecutor({
    tabId: 7, origin: 'https://example.com', signal,
    sendMessage: message => dispatch(message, { id: 'ext', url: 'panel' }),
  }) });
  assert.equal(await session.send('Inspect and click Next'), 'The page changed.');
  assert.deepEqual(targets, [{ tabId: 7, frameIds: [0] }, { tabId: 7, documentIds: ['doc'] }, { tabId: 7, frameIds: [0] }]);
  const result = model.doGenerateCalls[3].prompt.find(message => message.role === 'tool' && message.content.some(item => item.toolCallId === 'three'));
  assert.equal(result.content[0].output.value.data.title, 'After');
});

test('an image chat handled by the existing provider path remains in later agent text context', async () => {
  const { createAgentSession } = await import('../../src/features/chat/agentSession.ts');
  const model = new MockLanguageModelV4({ doGenerate: response([{ type: 'text', text: 'It is a cat.' }], 'stop') });
  const session = createAgentSession({ model, createExecutor: async () => ({
    navigate: async () => ({ ok: false, code: 'DISABLED', message: 'Unavailable', retryable: false }),
    close: async () => {},
  }) });
  assert.equal(typeof session.appendExternalTurn, 'function');
  session.appendExternalTurn('Describe the image', 'It shows a cat.');
  await session.send('What animal was it?');
  const prompt = model.doGenerateCalls[0].prompt;
  assert.equal(prompt.filter(message => message.role === 'user').length, 2);
  assert.ok(prompt.some(message => message.role === 'assistant' && message.content.some(item => item.text === 'It shows a cat.')));
});

test('a request after cancellation waits until the previous browser task finishes closing', async () => {
  const { createAgentSession } = await import('../../src/features/chat/agentSession.ts');
  let started;
  let releaseClose;
  const begun = new Promise(resolve => { started = resolve; });
  let calls = 0;
  const model = new MockLanguageModelV4({ doGenerate: async ({ abortSignal }) => {
    if (calls++ > 0) return response([{ type: 'text', text: 'Ready again' }], 'stop');
    return new Promise((_, reject) => {
      started();
      abortSignal.addEventListener('abort', () => reject(new DOMException('Cancelled', 'AbortError')), { once: true });
    });
  } });
  let executors = 0;
  const session = createAgentSession({ model, createExecutor: async () => ({
    navigate: async () => ({ ok: false, code: 'DISABLED', message: 'Unavailable', retryable: false }),
    close: ++executors === 1 ? () => new Promise(resolve => { releaseClose = resolve; }) : async () => {},
  }) });
  const old = session.send('First');
  await begun;
  session.cancel();
  const next = session.send('Second');
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(calls, 1);
  releaseClose();
  await assert.rejects(old);
  assert.equal(await next, 'Ready again');
});
