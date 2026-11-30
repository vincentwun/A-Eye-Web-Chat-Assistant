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

test('a timed-out operation prevents later queued actions from executing', async () => {
  const { createExecutionQueue } = await import('../../src/features/browser-agent/executionQueue.ts');
  const run = createExecutionQueue({ timeoutMs: 20 });
  let release;
  let executed = false;
  const first = run(() => new Promise(resolve => { release = resolve; }));
  const second = run(async () => { executed = true; });
  await assert.rejects(Promise.race([first, new Promise((_, reject) => setTimeout(() => reject(new Error('Operation did not time out')), 100))]), error => error.code === 'TIMEOUT');
  await assert.rejects(second, error => error.code === 'TIMEOUT');
  release();
  assert.equal(executed, false);
});

test('cancellation stops waiting for an in-flight operation and prevents queued actions', async () => {
  const { createExecutionQueue } = await import('../../src/features/browser-agent/executionQueue.ts');
  const controller = new AbortController();
  const run = createExecutionQueue({ signal: controller.signal });
  let release;
  let executed = false;
  const first = run(() => new Promise(resolve => { release = resolve; }));
  const second = run(async () => { executed = true; });
  await Promise.resolve();
  controller.abort();
  await assert.rejects(Promise.race([first, new Promise((_, reject) => setTimeout(() => reject(new Error('Cancellation did not complete')), 100))]), error => error.code === 'CANCELLED');
  await assert.rejects(second, error => error.code === 'CANCELLED');
  release();
  assert.equal(executed, false);
});
