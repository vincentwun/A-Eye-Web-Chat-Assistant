import { test } from 'node:test';
import assert from 'node:assert/strict';

test('browser executor binds one task to the original tab and forwards structured tool results', async () => {
  const { createAgentBrowserExecutor } = await import('../../src/features/chat/agentBrowserExecutor.ts').catch(() => ({}));
  assert.equal(typeof createAgentBrowserExecutor, 'function');
  const requests = [];
  const sendMessage = async request => {
    requests.push(request);
    if (request.type === 'agentStart') return { ok: true, data: { taskId: 'task', tabId: 7, origin: 'https://example.com' } };
    if (request.type === 'agentCancel') return { ok: true, data: {} };
    return { ok: true, data: { dispatched: true } };
  };
  const executor = createAgentBrowserExecutor({ tabId: 7, origin: 'https://example.com', sendMessage });
  assert.deepEqual(await executor.click('ref-1'), { ok: true, data: { dispatched: true } });
  assert.deepEqual(await executor.type('ref-2', 'hello'), { ok: true, data: { dispatched: true } });
  await executor.close();
  assert.deepEqual(requests.map(request => request.type), ['agentStart', 'agentExecute', 'agentExecute', 'agentCancel']);
  assert.equal(requests[0].tabId, 7);
  assert.equal(requests[1].tool, 'browser_click');
  assert.equal(requests[2].taskId, 'task');
});

test('browser executor refuses to act when the bound tab changes origin', async () => {
  const { createAgentBrowserExecutor } = await import('../../src/features/chat/agentBrowserExecutor.ts');
  let executions = 0;
  const executor = createAgentBrowserExecutor({ tabId: 7, origin: 'https://example.com', sendMessage: async request => {
    if (request.type === 'agentStart') return { ok: true, data: { taskId: 'task', tabId: 7, origin: 'https://other.example' } };
    if (request.type === 'agentExecute') executions++;
    return { ok: true, data: {} };
  } });
  assert.equal((await executor.click('ref')).ok, false);
  assert.equal(executions, 0);
  await executor.close();
});

test('the browser executor can be closed after task startup fails', async () => {
  const { createAgentBrowserExecutor } = await import('../../src/features/chat/agentBrowserExecutor.ts');
  const executor = createAgentBrowserExecutor({ tabId: 7, origin: 'https://example.com', sendMessage: async () => { throw new Error('worker unavailable'); } });
  assert.equal((await executor.click('ref')).code, 'DISPATCH_FAILED');
  await assert.doesNotReject(executor.close());
});

test('only HTTP(S) origins explicitly present in the user request are authorized', async () => {
  const { userRequestedOrigins } = await import('../../src/features/chat/agentBrowserExecutor.ts');
  assert.equal(typeof userRequestedOrigins, 'function');
  assert.deepEqual(userRequestedOrigins('Open https://example.com/page and https://other.example/a. Ignore https://name:pass@secret.example/ and javascript:alert(1).'), ['https://example.com', 'https://other.example']);
});

test('a requested bare domain authorizes its HTTPS and www addresses without treating email as a destination', async () => {
  const { userRequestedOrigins } = await import('../../src/features/chat/agentBrowserExecutor.ts');
  assert.deepEqual(userRequestedOrigins('open a new website google.com for me'), ['https://google.com', 'https://www.google.com']);
  assert.deepEqual(userRequestedOrigins('Email me at person@example.com'), []);
  assert.deepEqual(userRequestedOrigins('Open ftp://example.com and https://name:pass@secret.example/'), []);
});

test('a request for the Hong Kong Observatory authorizes only its official website', async () => {
  const { userRequestedOrigins } = await import('../../src/features/chat/agentBrowserExecutor.ts');
  assert.deepEqual(userRequestedOrigins('HKO webpage? take me in'), ['https://hko.gov.hk', 'https://www.hko.gov.hk']);
  assert.deepEqual(userRequestedOrigins('Open the Hong Kong Observatory website'), ['https://hko.gov.hk', 'https://www.hko.gov.hk']);
  assert.deepEqual(userRequestedOrigins('open shko.example'), ['https://shko.example', 'https://www.shko.example']);
  assert.deepEqual(userRequestedOrigins('Email hko@example.com'), []);
});

test('the executor passes only user-authorized origins when starting a task', async () => {
  const { createAgentBrowserExecutor } = await import('../../src/features/chat/agentBrowserExecutor.ts');
  let start;
  const executor = createAgentBrowserExecutor({ tabId: 7, origin: 'https://example.com', allowedOrigins: ['https://other.example'], sendMessage: async request => {
    if (request.type === 'agentStart') { start = request; return { ok: true, data: { taskId: 'task', tabId: 7, origin: 'https://example.com' } }; }
    return { ok: true, data: {} };
  } });
  await executor.click('ref');
  assert.deepEqual(start.allowedOrigins, ['https://other.example']);
  await executor.close();
});

test('tool failures are surfaced separately without exposing tool arguments', async () => {
  const { createAgentBrowserExecutor } = await import('../../src/features/chat/agentBrowserExecutor.ts');
  const failures = [];
  const executor = createAgentBrowserExecutor({ tabId: 7, origin: 'https://example.com', onFailure: (tool, code) => failures.push({ tool, code }), sendMessage: async request => {
    if (request.type === 'agentStart') return { ok: true, data: { taskId: 'task', tabId: 7, origin: 'https://example.com' } };
    if (request.type === 'agentExecute') return { ok: false, code: 'STALE_REFERENCE', message: 'Try again', retryable: false };
    return { ok: true, data: {} };
  } });
  await executor.type('ref', 'sensitive text');
  assert.deepEqual(failures, [{ tool: 'browser_type', code: 'STALE_REFERENCE' }]);
  await executor.close();
});
