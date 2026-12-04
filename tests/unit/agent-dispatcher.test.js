import { test } from 'node:test';
import assert from 'node:assert/strict';

test('repeated unverifiable snapshots exhaust the task failure limit', async () => {
  const { createAgentDispatcher } = await import('../../src/background/agentDispatcher.ts');
  const tabs = { get: async id => ({ id, url: 'https://example.com/', status: 'complete' }), update: async () => {} };
  const scripting = { executeScript: async () => [] };
  const dispatch = createAgentDispatcher({ extensionId: 'ext', sidePanelUrl: 'panel', tabs, scripting, taskTimeoutMs: 300 });
  const panel = { id: 'ext', url: 'panel' };
  const taskId = (await dispatch({ type: 'agentStart', tabId: 7 }, panel)).data.taskId;
  const request = { type: 'agentExecute', taskId, tool: 'browser_snapshot', input: {} };
  for (let i = 0; i < 3; i++) assert.equal((await dispatch(request, panel)).code, 'SNAPSHOT_FAILED');
  assert.equal((await dispatch(request, panel)).code, 'TASK_NOT_FOUND');
});

test('only the extension side panel can start and control a task on its bound tab', async () => {
  const { createAgentDispatcher } = await import('../../src/background/agentDispatcher.ts').catch(() => ({}));
  assert.equal(typeof createAgentDispatcher, 'function');
  const tabs = {
    get: async id => ({ id, url: 'https://example.com/start', status: 'complete' }),
    update: async () => { throw new Error('must not navigate'); },
  };
  const dispatcher = createAgentDispatcher({ extensionId: 'extension', sidePanelUrl: 'chrome-extension://extension/sidepanel.html', tabs });
  const panel = { id: 'extension', url: 'chrome-extension://extension/sidepanel.html' };
  const page = { id: 'extension', url: 'https://example.com/', tab: { id: 7 } };
  assert.equal((await dispatcher({ type: 'agentStart', tabId: 7 }, page)).code, 'UNTRUSTED_SENDER');
  const started = await dispatcher({ type: 'agentStart', tabId: 7 }, panel);
  assert.equal(started.ok, true);
  assert.equal((await dispatcher({ type: 'agentStart', tabId: 7 }, panel)).code, 'TAB_BUSY');
  assert.equal((await dispatcher({ type: 'agentExecute', taskId: started.data.taskId, tool: 'browser_navigate', input: { url: 'https://other.example/' } }, panel)).code, 'SCOPE_REJECTED');
  assert.equal((await dispatcher({ type: 'agentExecute', taskId: started.data.taskId, tool: 'browser_click', input: {} }, panel)).code, 'INVALID_INPUT');
  assert.equal((await dispatcher({ type: 'agentCancel', taskId: started.data.taskId }, panel)).ok, true);
  assert.equal((await dispatcher({ type: 'agentExecute', taskId: started.data.taskId, tool: 'browser_navigate', input: { url: 'https://example.com/' } }, panel)).code, 'TASK_NOT_FOUND');
  const restartedWorker = createAgentDispatcher({ extensionId: 'extension', sidePanelUrl: 'chrome-extension://extension/sidepanel.html', tabs });
  assert.equal((await restartedWorker({ type: 'agentCancel', taskId: started.data.taskId }, panel)).code, 'TASK_NOT_FOUND');
});

test('a timed-out browser operation keeps the tab locked until it settles', async () => {
  const { createAgentDispatcher } = await import('../../src/background/agentDispatcher.ts');
  let release;
  let gets = 0;
  const tab = { id: 7, url: 'https://example.com/start', status: 'complete' };
  const tabs = { get: async () => ++gets === 1 ? tab : new Promise(resolve => { release = () => resolve(tab); }), update: async () => {} };
  const dispatcher = createAgentDispatcher({ extensionId: 'extension', sidePanelUrl: 'panel', tabs, operationTimeoutMs: 20, taskTimeoutMs: 150 });
  const panel = { id: 'extension', url: 'panel' };
  const started = await dispatcher({ type: 'agentStart', tabId: 7 }, panel);
  const pending = dispatcher({ type: 'agentExecute', taskId: started.data.taskId, tool: 'browser_navigate', input: { url: 'https://example.com/next' } }, panel);
  const result = await Promise.race([pending, new Promise(resolve => setTimeout(() => resolve({ code: 'NO_TIMEOUT' }), 80))]);
  if (result.code === 'NO_TIMEOUT') release();
  assert.equal(result.code, 'TIMEOUT');
  assert.equal((await dispatcher({ type: 'agentStart', tabId: 7 }, panel)).code, 'TAB_BUSY');
  release();
});

test('starting a task times out if the tab cannot be inspected', async () => {
  const { createAgentDispatcher } = await import('../../src/background/agentDispatcher.ts');
  const tabs = { get: () => new Promise(() => {}), update: async () => {} };
  const dispatcher = createAgentDispatcher({ extensionId: 'ext', sidePanelUrl: 'panel', tabs, operationTimeoutMs: 20 });
  const pending = dispatcher({ type: 'agentStart', tabId: 7 }, { id: 'ext', url: 'panel' });
  const result = await Promise.race([pending, new Promise(resolve => setTimeout(() => resolve({ code: 'NO_TIMEOUT' }), 100))]);
  assert.equal(result.code, 'TIMEOUT');
});

test('repeated failed actions stop the task before it can execute more operations', async () => {
  const { createAgentDispatcher } = await import('../../src/background/agentDispatcher.ts');
  const tabs = { get: async id => ({ id, url: 'https://example.com/', status: 'complete' }), update: async () => { throw new Error('unexpected'); } };
  const dispatcher = createAgentDispatcher({ extensionId: 'ext', sidePanelUrl: 'panel', tabs, taskTimeoutMs: 200 });
  const panel = { id: 'ext', url: 'panel' };
  const started = await dispatcher({ type: 'agentStart', tabId: 7 }, panel);
  const request = { type: 'agentExecute', taskId: started.data.taskId, tool: 'browser_navigate', input: { url: 'https://other.example/' } };
  for (let i = 0; i < 3; i++) assert.equal((await dispatcher(request, panel)).code, 'SCOPE_REJECTED');
  assert.equal((await dispatcher(request, panel)).code, 'TASK_NOT_FOUND');
});

test('an uncertain navigation closes the task and is not retried', async () => {
  const { createAgentDispatcher } = await import('../../src/background/agentDispatcher.ts');
  let updates = 0;
  const tabs = { get: async id => ({ id, url: 'https://example.com/', status: 'complete' }), update: async () => { updates++; throw new Error('unknown outcome'); } };
  const dispatcher = createAgentDispatcher({ extensionId: 'ext', sidePanelUrl: 'panel', tabs, taskTimeoutMs: 200 });
  const panel = { id: 'ext', url: 'panel' };
  const started = await dispatcher({ type: 'agentStart', tabId: 7 }, panel);
  const request = { type: 'agentExecute', taskId: started.data.taskId, tool: 'browser_navigate', input: { url: 'https://example.com/next' } };
  assert.equal((await dispatcher(request, panel)).code, 'NAVIGATION_FAILED');
  assert.equal((await dispatcher(request, panel)).code, 'TASK_NOT_FOUND');
  assert.equal(updates, 1);
});

test('cancelling during a tab check prevents navigation and keeps the tab locked until the check finishes', async () => {
  const { createAgentDispatcher } = await import('../../src/background/agentDispatcher.ts');
  let release;
  let gets = 0;
  let updates = 0;
  const tab = { id: 7, url: 'https://example.com/', status: 'complete' };
  const tabs = { get: async () => ++gets !== 2 ? tab : new Promise(resolve => { release = () => resolve(tab); }), update: async () => { updates++; } };
  const dispatcher = createAgentDispatcher({ extensionId: 'ext', sidePanelUrl: 'panel', tabs, taskTimeoutMs: 300 });
  const panel = { id: 'ext', url: 'panel' };
  const started = await dispatcher({ type: 'agentStart', tabId: 7 }, panel);
  const pending = dispatcher({ type: 'agentExecute', taskId: started.data.taskId, tool: 'browser_navigate', input: { url: 'https://example.com/next' } }, panel);
  await Promise.resolve();
  assert.equal((await dispatcher({ type: 'agentCancel', taskId: started.data.taskId }, panel)).ok, true);
  assert.equal((await pending).code, 'CANCELLED');
  assert.equal((await dispatcher({ type: 'agentStart', tabId: 7 }, panel)).code, 'TAB_BUSY');
  release();
  await new Promise(resolve => setTimeout(resolve, 0));
  assert.equal(updates, 0);
  const next = await dispatcher({ type: 'agentStart', tabId: 7 }, panel);
  assert.equal(next.ok, true);
  await dispatcher({ type: 'agentCancel', taskId: next.data.taskId }, panel);
});

test('snapshots are captured from the bound tab and require a top-frame document identity', async () => {
  const { createAgentDispatcher } = await import('../../src/background/agentDispatcher.ts');
  const tab = { id: 7, url: 'https://example.com/', status: 'complete' };
  const tabs = { get: async () => tab, update: async () => {} };
  let capturedTarget;
  let documentId = 'doc-1';
  const scripting = { executeScript: async request => {
    capturedTarget = request.target;
    return [{ frameId: 0, documentId, result: { title: 'Page', elements: [{ ref: 'ref-1', role: 'button', name: 'Search' }] } }];
  } };
  const dispatcher = createAgentDispatcher({ extensionId: 'ext', sidePanelUrl: 'panel', tabs, scripting, taskTimeoutMs: 300 });
  const panel = { id: 'ext', url: 'panel' };
  const started = await dispatcher({ type: 'agentStart', tabId: 7 }, panel);
  const request = { type: 'agentExecute', taskId: started.data.taskId, tool: 'browser_snapshot', input: {} };
  assert.deepEqual(await dispatcher(request, panel), { ok: true, data: { title: 'Page', elements: [{ ref: 'ref-1', role: 'button', name: 'Search' }] } });
  assert.deepEqual(capturedTarget, { tabId: 7, frameIds: [0] });
  documentId = undefined;
  assert.equal((await dispatcher(request, panel)).code, 'SNAPSHOT_FAILED');
  await dispatcher({ type: 'agentCancel', taskId: started.data.taskId }, panel);
});

test('clicks target the snapshot document and require a fresh snapshot afterward', async () => {
  const { createAgentDispatcher } = await import('../../src/background/agentDispatcher.ts');
  const tabs = { get: async id => ({ id, url: 'https://example.com/', status: 'complete' }), update: async () => {} };
  const targets = [];
  const scripting = { executeScript: async request => {
    targets.push(request.target);
    return [{ frameId: 0, documentId: 'document-1', result: targets.length === 1 ? { title: 'Page', elements: [{ ref: 'ref-1', role: 'button', name: 'Search' }] } : { ok: true, data: { dispatched: true } } }];
  } };
  const dispatcher = createAgentDispatcher({ extensionId: 'ext', sidePanelUrl: 'panel', tabs, scripting, taskTimeoutMs: 300 });
  const panel = { id: 'ext', url: 'panel' };
  const taskId = (await dispatcher({ type: 'agentStart', tabId: 7 }, panel)).data.taskId;
  const click = { type: 'agentExecute', taskId, tool: 'browser_click', input: { ref: 'ref-1' } };
  assert.equal((await dispatcher(click, panel)).code, 'STALE_REFERENCE');
  assert.equal((await dispatcher({ type: 'agentExecute', taskId, tool: 'browser_snapshot', input: {} }, panel)).ok, true);
  assert.equal((await dispatcher(click, panel)).ok, true);
  assert.deepEqual(targets[1], { tabId: 7, documentIds: ['document-1'] });
  assert.equal((await dispatcher(click, panel)).code, 'STALE_REFERENCE');
  await dispatcher({ type: 'agentCancel', taskId }, panel);
});

test('typing accepts bounded text only after a snapshot and targets its document', async () => {
  const { createAgentDispatcher } = await import('../../src/background/agentDispatcher.ts');
  const tabs = { get: async id => ({ id, url: 'https://example.com/', status: 'complete' }), update: async () => {} };
  const calls = [];
  const scripting = { executeScript: async request => {
    calls.push(request);
    return [{ frameId: 0, documentId: 'doc', result: calls.length === 1 ? { title: '', elements: [{ ref: 'ref', role: 'input', name: 'Search' }] } : { ok: true, data: { dispatched: true } } }];
  } };
  const dispatch = createAgentDispatcher({ extensionId: 'ext', sidePanelUrl: 'panel', tabs, scripting, taskTimeoutMs: 300 });
  const panel = { id: 'ext', url: 'panel' };
  const taskId = (await dispatch({ type: 'agentStart', tabId: 7 }, panel)).data.taskId;
  await dispatch({ type: 'agentExecute', taskId, tool: 'browser_snapshot', input: {} }, panel);
  assert.equal((await dispatch({ type: 'agentExecute', taskId, tool: 'browser_type', input: { ref: 'ref', text: 'hello' } }, panel)).ok, true);
  assert.deepEqual(calls[1].target, { tabId: 7, documentIds: ['doc'] });
  assert.deepEqual(calls[1].args.slice(2), ['ref', 'type', 'hello']);
  await dispatch({ type: 'agentCancel', taskId }, panel);
});

test('keypress rejects unsupported keys and dispatches allowed keys to the snapshot document', async () => {
  const { createAgentDispatcher } = await import('../../src/background/agentDispatcher.ts');
  const tabs = { get: async id => ({ id, url: 'https://example.com/', status: 'complete' }), update: async () => {} };
  const calls = [];
  const scripting = { executeScript: async request => {
    calls.push(request);
    return [{ frameId: 0, documentId: 'doc', result: calls.length === 1 ? { title: '', elements: [{ ref: 'ref', role: 'button', name: 'Next' }] } : { ok: true, data: { dispatched: true } } }];
  } };
  const dispatch = createAgentDispatcher({ extensionId: 'ext', sidePanelUrl: 'panel', tabs, scripting, taskTimeoutMs: 300 });
  const panel = { id: 'ext', url: 'panel' };
  const taskId = (await dispatch({ type: 'agentStart', tabId: 7 }, panel)).data.taskId;
  await dispatch({ type: 'agentExecute', taskId, tool: 'browser_snapshot', input: {} }, panel);
  assert.equal((await dispatch({ type: 'agentExecute', taskId, tool: 'browser_press_key', input: { ref: 'ref', key: 'Enter' } }, panel)).code, 'INVALID_INPUT');
  assert.equal((await dispatch({ type: 'agentExecute', taskId, tool: 'browser_press_key', input: { ref: 'ref', key: 'ArrowDown' } }, panel)).ok, true);
  assert.deepEqual(calls[1].args.slice(2), ['ref', 'key', 'ArrowDown']);
  await dispatch({ type: 'agentCancel', taskId }, panel);
});

test('snapshot closes the task if the tab leaves its authorized origin', async () => {
  const { createAgentDispatcher } = await import('../../src/background/agentDispatcher.ts');
  let url = 'https://example.com/';
  const tabs = { get: async id => ({ id, url, status: 'complete' }), update: async () => {} };
  const dispatch = createAgentDispatcher({ extensionId: 'ext', sidePanelUrl: 'panel', tabs, taskTimeoutMs: 300 });
  const panel = { id: 'ext', url: 'panel' };
  const taskId = (await dispatch({ type: 'agentStart', tabId: 7 }, panel)).data.taskId;
  url = 'https://other.example/';
  const request = { type: 'agentExecute', taskId, tool: 'browser_snapshot', input: {} };
  assert.equal((await dispatch(request, panel)).code, 'SCOPE_CHANGED');
  url = 'https://example.com/';
  assert.equal((await dispatch(request, panel)).code, 'TASK_NOT_FOUND');
});

test('page reads use the authorized tab and return structured bounded text', async () => {
  const { createAgentDispatcher } = await import('../../src/background/agentDispatcher.ts');
  const tabs = { get: async id => ({ id, url: 'https://example.com/', status: 'complete' }), update: async () => {} };
  let request;
  const scripting = { executeScript: async value => { request = value; return [{ frameId: 0, documentId: 'doc', result: { title: 'Article', text: 'Visible text' } }]; } };
  const dispatch = createAgentDispatcher({ extensionId: 'ext', sidePanelUrl: 'panel', tabs, scripting, taskTimeoutMs: 300 });
  const panel = { id: 'ext', url: 'panel' };
  const taskId = (await dispatch({ type: 'agentStart', tabId: 7 }, panel)).data.taskId;
  assert.deepEqual(await dispatch({ type: 'agentExecute', taskId, tool: 'browser_read_page', input: {} }, panel), { ok: true, data: { title: 'Article', text: 'Visible text' } });
  assert.deepEqual(request.target, { tabId: 7, frameIds: [0] });
  assert.equal(request.args[2], 'read');
  await dispatch({ type: 'agentCancel', taskId }, panel);
});

test('a task may navigate to an explicitly authorized origin and bind subsequent reads to it', async () => {
  const { createAgentDispatcher } = await import('../../src/background/agentDispatcher.ts');
  let tab = { id: 7, url: 'https://example.com/', status: 'complete' };
  const tabs = { get: async () => tab, update: async (_, changes) => { tab = { ...tab, url: changes.url }; } };
  const scripting = { executeScript: async request => [{ frameId: 0, documentId: 'doc', result: { title: request.args[1], text: 'New page' } }] };
  const dispatch = createAgentDispatcher({ extensionId: 'ext', sidePanelUrl: 'panel', tabs, scripting, taskTimeoutMs: 300 });
  const panel = { id: 'ext', url: 'panel' };
  const started = await dispatch({ type: 'agentStart', tabId: 7, allowedOrigins: ['https://other.example'] }, panel);
  assert.equal(started.ok, true);
  const taskId = started.data.taskId;
  const result = await dispatch({ type: 'agentExecute', taskId, tool: 'browser_navigate', input: { url: 'https://other.example/page' } }, panel);
  assert.equal(result.ok, true);
  const page = await dispatch({ type: 'agentExecute', taskId, tool: 'browser_read_page', input: {} }, panel);
  assert.equal(page.data.title, 'https://other.example');
  await dispatch({ type: 'agentCancel', taskId }, panel);
});

test('an explicit navigation can start from a Chrome new tab without authorizing other origins', async () => {
  const { createAgentDispatcher } = await import('../../src/background/agentDispatcher.ts');
  let tab = { id: 7, url: 'chrome://newtab/', status: 'complete' };
  const tabs = { get: async () => tab, update: async (id, { url }) => { tab = { id, url, status: 'complete' }; } };
  const dispatcher = createAgentDispatcher({ extensionId: 'ext', sidePanelUrl: 'panel', tabs });
  const panel = { id: 'ext', url: 'panel' };
  const started = await dispatcher({ type: 'agentStart', tabId: 7, allowedOrigins: ['https://www.google.com'] }, panel);
  assert.equal(started.ok, true);
  const taskId = started.data.taskId;
  assert.equal((await dispatcher({ type: 'agentExecute', taskId, tool: 'browser_navigate', input: { url: 'https://other.example/' } }, panel)).code, 'SCOPE_REJECTED');
  const result = await dispatcher({ type: 'agentExecute', taskId, tool: 'browser_navigate', input: { url: 'https://www.google.com/' } }, panel);
  assert.equal(result.ok, true);
  await dispatcher({ type: 'agentCancel', taskId }, panel);
});

test('a blank tab scope cannot authorize a different internal page or inspect a new tab', async () => {
  const { createAgentDispatcher } = await import('../../src/background/agentDispatcher.ts');
  let tab = { id: 7, url: 'chrome://settings/', status: 'complete' };
  let updates = 0;
  const tabs = { get: async () => tab, update: async () => { updates++; } };
  const dispatcher = createAgentDispatcher({ extensionId: 'ext', sidePanelUrl: 'panel', tabs });
  const panel = { id: 'ext', url: 'panel' };
  assert.equal((await dispatcher({ type: 'agentStart', tabId: 7, allowedOrigins: ['https://www.google.com'] }, panel)).code, 'INVALID_TAB');
  tab = { ...tab, url: 'chrome://newtab/' };
  const started = await dispatcher({ type: 'agentStart', tabId: 7, allowedOrigins: ['https://www.google.com'] }, panel);
  assert.equal(started.ok, true);
  tab = { ...tab, url: 'about:blank' };
  const result = await dispatcher({ type: 'agentExecute', taskId: started.data.taskId, tool: 'browser_navigate', input: { url: 'https://www.google.com/' } }, panel);
  assert.equal(result.code, 'SCOPE_CHANGED');
  assert.equal(updates, 0);
});
