import { test } from 'node:test';
import assert from 'node:assert/strict';

test('browser operations run in order even when requested concurrently', async () => {
  const { createExecutionQueue } = await import('../../src/features/browser-agent/executionQueue.ts').catch(() => ({}));
  assert.equal(typeof createExecutionQueue, 'function');
  const run = createExecutionQueue();
  const events = [];
  const first = run(async () => { events.push('start'); await new Promise(resolve => setTimeout(resolve, 5)); events.push('end'); return 'first'; });
  const second = run(async () => { events.push('second'); return 'second'; });
  assert.deepEqual(await Promise.all([first, second]), ['first', 'second']);
  assert.deepEqual(events, ['start', 'end', 'second']);
});

test('browser operations stop before exceeding their invocation budget', async () => {
  const { createExecutionQueue } = await import('../../src/features/browser-agent/executionQueue.ts').catch(() => ({}));
  assert.equal(typeof createExecutionQueue, 'function');
  const run = createExecutionQueue({ limit: 1 });
  let calls = 0;
  await run(async () => { calls++; });
  await assert.rejects(run(async () => { calls++; }), /budget/i);
  assert.equal(calls, 1);
});

test('cancelled queued operations do not execute and failures do not block the queue', async () => {
  const { createExecutionQueue } = await import('../../src/features/browser-agent/executionQueue.ts').catch(() => ({}));
  assert.equal(typeof createExecutionQueue, 'function');
  const controller = new AbortController();
  const run = createExecutionQueue({ signal: controller.signal });
  await assert.rejects(run(async () => { throw new Error('failure'); }), /failure/);
  assert.equal(await run(async () => 'continued'), 'continued');
  controller.abort();
  let executed = false;
  await assert.rejects(run(async () => { executed = true; }), /cancel/i);
  assert.equal(executed, false);
});
