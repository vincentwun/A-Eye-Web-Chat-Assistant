import { test } from 'node:test';
import assert from 'node:assert/strict';

test('background initializes missing defaults, opens the side panel and routes shortcuts', async () => {
  // WXT imports the runtime module while inspecting the entrypoint at build time.
  // Importing it must not require browser globals or register any listeners.
  const { registerBackgroundListeners } = await import('../../src/background/backgroundRuntime.ts');
  const listeners = {};
  const sent = [];
  let saved;
  let panelBehavior;
  globalThis.chrome = {
    runtime: { id: 'ext', getURL: path => `chrome-extension://ext/${path}`, onInstalled: { addListener: fn => { listeners.installed = fn; } }, onMessage: { addListener: fn => { listeners.message = fn; } }, sendMessage: async message => sent.push(message), getManifest: () => ({ version: 'test' }) },
    tabs: {},
    storage: { local: { get: async () => ({ apiSettings: { existing: true } }), set: async values => { saved = values; } } },
    sidePanel: { setPanelBehavior: options => { panelBehavior = options; } },
    commands: { onCommand: { addListener: fn => { listeners.command = fn; } } },
  };
  try {
    registerBackgroundListeners();
    assert.deepEqual(panelBehavior, { openPanelOnActionClick: true });
    await listeners.installed({ reason: 'install' });
    assert.equal(saved.apiSettings.openRouterModelName, 'nvidia/nemotron-3.5-super-vl:free');
    assert.equal(saved.apiSettings.openRouterModelsMigrated, true);
    assert.ok(saved.userPrompts);
    assert.ok(saved['aeye-voice-settings']);
    listeners.command('toggle-api-mode');
    listeners.command('toggle-voice-input');
    listeners.command('toggle-repeat');
    assert.deepEqual(sent, [{ type: 'toggleApiMode' }, { type: 'toggleVoiceInput' }, { type: 'toggleRepeat' }]);
    assert.equal(listeners.message({ type: 'unknown' }, {}, () => {}), false);
    assert.equal(listeners.message({ type: 'executeActions', actions: [{ action: 'navigate', url: 'https://example.com/' }] }, {}, () => {}), false);
  } finally {
    delete globalThis.chrome;
  }
});

test('background dispatches agent messages only for a trusted side panel', async () => {
  const { registerBackgroundListeners } = await import('../../src/background/backgroundRuntime.ts');
  let listener;
  globalThis.chrome = {
    runtime: { id: 'ext', getURL: path => `chrome-extension://ext/${path}`, onInstalled: { addListener() {} }, onMessage: { addListener: fn => { listener = fn; } } },
    sidePanel: { setPanelBehavior() {} }, commands: { onCommand: { addListener() {} } },
    tabs: { get: async id => ({ id, url: 'https://example.com/', status: 'complete' }), update: async () => {} },
  };
  const send = (request, sender) => new Promise(resolve => {
    assert.equal(listener(request, sender, resolve), true);
  });
  try {
    registerBackgroundListeners();
    const panel = { id: 'ext', url: 'chrome-extension://ext/sidepanel.html' };
    const denied = await send({ type: 'agentStart', tabId: 7 }, { id: 'ext', url: 'https://example.com/', tab: { id: 7 } });
    assert.equal(denied.code, 'UNTRUSTED_SENDER');
    const started = await send({ type: 'agentStart', tabId: 7 }, panel);
    assert.equal(started.ok, true);
    assert.equal((await send({ type: 'agentCancel', taskId: started.data.taskId }, panel)).ok, true);
  } finally { delete globalThis.chrome; }
});


test('extension update removes the retired API key while preserving proxy settings', async () => {
  const { registerBackgroundListeners } = await import('../../src/background/backgroundRuntime.ts');
  let installed;
  let data = { apiSettings: { cloudProvider: 'gemini', cloudApiMethod: 'proxy', cloudApiKey: 'old', gcpApiKey: 'keep', cloudProxyUrl: 'https://proxy.invalid' }, userPrompts: {}, 'aeye-voice-settings': {} };
  globalThis.chrome = {
    runtime: { id: 'ext', getURL: path => path, getManifest: () => ({ version: 'test' }), onInstalled: { addListener: fn => { installed = fn; } }, onMessage: { addListener() {} } },
    storage: { local: { get: async () => structuredClone(data), set: async value => { Object.assign(data, value); } } },
    tabs: {}, scripting: {}, sidePanel: { setPanelBehavior() {} }, commands: { onCommand: { addListener() {} } },
  };
  try {
    registerBackgroundListeners();
    await installed({ reason: 'update' });
    assert.deepEqual(data.apiSettings, { cloudProvider: 'gemini', cloudApiMethod: 'proxy', gcpApiKey: 'keep', cloudProxyUrl: 'https://proxy.invalid', openRouterModelName: 'nvidia/nemotron-3.5-super-vl:free', openRouterModelsMigrated: true });
    data.apiSettings = { cloudProvider: 'gemini', cloudApiMethod: 'direct', cloudApiKey: 'old', openRouterApiKey: 'keep' };
    await installed({ reason: 'update' });
    assert.deepEqual(data.apiSettings, { cloudProvider: 'openrouter', cloudApiMethod: 'direct', openRouterApiKey: 'keep', openRouterModelName: 'nvidia/nemotron-3.5-super-vl:free', openRouterModelsMigrated: true });
    data.apiSettings.openRouterModelName = 'custom/model';
    await installed({ reason: 'update' });
    assert.equal(data.apiSettings.openRouterModelName, 'custom/model');
  } finally { delete globalThis.chrome; }
});
