import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MockLanguageModelV4 } from 'ai/test';

const response = (content, reason) => ({ content, finishReason: { unified: reason, raw: reason },
  usage: { inputTokens: { total: 1, noCache: 1, cacheRead: 0, cacheWrite: 0 }, outputTokens: { total: 1, text: 1, reasoning: 0 } }, warnings: [] });
const call = (id, name, input) => response([{ type: 'tool-call', toolCallId: id, toolName: name, input: JSON.stringify(input) }], 'tool-calls');
const answer = () => response([{ type: 'text', text: 'Done' }], 'stop');

test('live verification reports chat, single tool, sequential tools, and browser-tool outcomes', async () => {
  const { verifyLiveModel } = await import('../../scripts/verify-live-agent.mjs').catch(() => ({}));
  assert.equal(typeof verifyLiveModel, 'function');
  const model = new MockLanguageModelV4({ doGenerate: [
    response([{ type: 'text', text: '4' }], 'stop'), call('one', 'probe', { value: 'first' }), answer(),
    call('two', 'capability_probe', { value: 'first' }), call('three', 'capability_probe', { value: 'second' }), answer(),
    call('four', 'browser_navigate', { url: 'https://example.com/' }), call('five', 'browser_snapshot', {}), answer(),
  ] });
  const report = await verifyLiveModel(model, { activeApiMode: 'cloud', cloudProvider: 'openrouter', openRouterModelName: 'test' });
  assert.deepEqual(report, { chat: true, singleTool: true, twoStepTools: true, browserTools: true });
});

test('live verification fails the browser task when the model navigates to the wrong URL', async () => {
  const { verifyLiveModel } = await import('../../scripts/verify-live-agent.mjs');
  const model = new MockLanguageModelV4({ doGenerate: [
    response([{ type: 'text', text: '4' }], 'stop'), call('one', 'probe', { value: 'first' }), answer(),
    call('two', 'capability_probe', { value: 'first' }), call('three', 'capability_probe', { value: 'second' }), answer(),
    call('four', 'browser_navigate', { url: 'https://example.com/wrong' }), call('five', 'browser_snapshot', {}), answer(),
  ] });
  const report = await verifyLiveModel(model, { activeApiMode: 'cloud', cloudProvider: 'openrouter', openRouterModelName: 'test' });
  assert.deepEqual(report, { chat: true, singleTool: true, twoStepTools: true, browserTools: false });
});

test('live verification reports a failed chat and continues checking other capabilities', async () => {
  const { verifyLiveModel } = await import('../../scripts/verify-live-agent.mjs').catch(() => ({}));
  assert.equal(typeof verifyLiveModel, 'function');
  const model = new MockLanguageModelV4({ doGenerate: async () => { throw new Error('network failure'); } });
  const report = await verifyLiveModel(model, { activeApiMode: 'cloud', cloudProvider: 'openrouter', openRouterModelName: 'test' });
  assert.deepEqual(report, { chat: false, singleTool: false, twoStepTools: false, browserTools: false });
});
