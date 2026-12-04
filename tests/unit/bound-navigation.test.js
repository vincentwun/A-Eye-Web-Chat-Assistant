import { test } from 'node:test';
import assert from 'node:assert/strict';

test('bound navigation updates only the authorized tab and reports its actual final URL', async () => {
  const { navigateBoundTab } = await import('../../src/features/browser-agent/boundNavigation.ts').catch(() => ({}));
  assert.equal(typeof navigateBoundTab, 'function');
  let tab = { id: 7, url: 'https://example.com/start', status: 'complete' };
  const updates = [];
  const tabs = { get: async id => { assert.equal(id, 7); return tab; }, update: async (id, changes) => { updates.push(id); tab = { ...tab, url: changes.url }; return tab; } };
  const result = await navigateBoundTab({ tabId: 7, origin: 'https://example.com' }, 'https://example.com/next', tabs);
  assert.deepEqual(updates, [7]);
  assert.deepEqual(result, { ok: true, data: { url: 'https://example.com/next' } });
});

test('bound navigation rejects unauthorized targets or a tab that left its scope', async () => {
  const { navigateBoundTab } = await import('../../src/features/browser-agent/boundNavigation.ts').catch(() => ({}));
  assert.equal(typeof navigateBoundTab, 'function');
  let updated = false;
  const tabs = { get: async () => ({ id: 7, url: 'https://other.example/', status: 'complete' }), update: async () => { updated = true; } };
  assert.equal((await navigateBoundTab({ tabId: 7, origin: 'https://example.com' }, 'https://other.example/', tabs)).ok, false);
  assert.equal((await navigateBoundTab({ tabId: 7, origin: 'https://example.com' }, 'https://example.com/', tabs)).ok, false);
  assert.equal(updated, false);
});

test('bound navigation does not report success for redirects outside scope or an unfinished load', async () => {
  const { navigateBoundTab } = await import('../../src/features/browser-agent/boundNavigation.ts').catch(() => ({}));
  assert.equal(typeof navigateBoundTab, 'function');
  for (const after of [{ id: 7, url: 'https://other.example/', status: 'complete' }, { id: 7, url: 'https://example.com/next', status: 'loading' }]) {
    let changed = false;
    const tabs = { get: async () => changed ? after : { id: 7, url: 'https://example.com/', status: 'complete' }, update: async () => { changed = true; } };
    assert.equal((await navigateBoundTab({ tabId: 7, origin: 'https://example.com' }, 'https://example.com/next', tabs, { timeoutMs: 5, pollMs: 1 })).ok, false);
  }
});

test('reloading an already complete URL is not mistaken for a completed navigation', async () => {
  const { navigateBoundTab } = await import('../../src/features/browser-agent/boundNavigation.ts');
  const tabs = { get: async () => ({ id: 7, url: 'https://example.com/', status: 'complete' }), update: async () => {} };
  const result = await navigateBoundTab({ tabId: 7, origin: 'https://example.com' }, 'https://example.com/', tabs, { timeoutMs: 5, pollMs: 1 });
  assert.equal(result.ok, false);
  assert.equal(result.code, 'NAVIGATION_UNVERIFIED');
});

test('bound navigation waits for a loading tab to finish before reporting the final state', async () => {
  const { navigateBoundTab } = await import('../../src/features/browser-agent/boundNavigation.ts');
  let updated = false;
  let checks = 0;
  const tabs = {
    get: async () => !updated ? { id: 7, url: 'https://example.com/start', status: 'complete' }
      : { id: 7, url: 'https://example.com/next', status: ++checks >= 2 ? 'complete' : 'loading' },
    update: async () => { updated = true; },
  };
  const result = await navigateBoundTab({ tabId: 7, origin: 'https://example.com' }, 'https://example.com/next', tabs, { timeoutMs: 100, pollMs: 1 });
  assert.deepEqual(result, { ok: true, data: { url: 'https://example.com/next' } });
});

test('bound navigation can use another origin explicitly authorized for the task', async () => {
  const { navigateBoundTab } = await import('../../src/features/browser-agent/boundNavigation.ts');
  let tab = { id: 7, url: 'https://example.com/start', status: 'complete' };
  const tabs = { get: async () => tab, update: async (id, changes) => { tab = { ...tab, url: changes.url }; } };
  const result = await navigateBoundTab({ tabId: 7, origin: 'https://example.com', allowedOrigins: ['https://example.com', 'https://other.example'] }, 'https://other.example/path', tabs);
  assert.deepEqual(result, { ok: true, data: { url: 'https://other.example/path' } });
});

test('navigation accepts a completed redirect to an authorized www origin', async () => {
  const { navigateBoundTab } = await import('../../src/features/browser-agent/boundNavigation.ts');
  let updated = false;
  const tabs = { get: async () => updated ? { id: 7, url: 'https://www.google.com/', status: 'complete' } : { id: 7, url: 'https://example.com/', status: 'complete' }, update: async () => { updated = true; } };
  const result = await navigateBoundTab({ tabId: 7, origin: 'https://example.com', allowedOrigins: ['https://example.com', 'https://google.com', 'https://www.google.com'] }, 'https://google.com/', tabs);
  assert.deepEqual(result, { ok: true, data: { url: 'https://www.google.com/' } });
});

test('cross-origin navigation waits while the authorized tab still reports its previous URL', async () => {
  const { navigateBoundTab } = await import('../../src/features/browser-agent/boundNavigation.ts');
  let updated = false;
  let checks = 0;
  const tabs = {
    get: async () => !updated || ++checks === 1 ? { id: 7, url: 'https://example.com/start', status: 'complete' } : { id: 7, url: 'https://other.example/path', status: 'complete' },
    update: async () => { updated = true; },
  };
  const result = await navigateBoundTab({ tabId: 7, origin: 'https://example.com', allowedOrigins: ['https://example.com', 'https://other.example'] }, 'https://other.example/path', tabs, { timeoutMs: 100, pollMs: 1 });
  assert.equal(result.ok, true);
});
