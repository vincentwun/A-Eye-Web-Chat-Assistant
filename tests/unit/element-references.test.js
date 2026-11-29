import { test } from 'node:test';
import assert from 'node:assert/strict';

test('element references resolve only in their task tab, document and frame', async () => {
  const { createElementReferences } = await import('../../src/features/browser-agent/elementReferences.ts').catch(() => ({}));
  assert.equal(typeof createElementReferences, 'function');
  const refs = createElementReferences({ tabId: 7, documentId: 'doc-1', frameId: 0 });
  const [ref] = refs.replace([{ selector: '#submit', text: 'Submit' }]);
  assert.doesNotMatch(ref, /submit/i);
  assert.deepEqual(refs.resolve(ref, { tabId: 7, documentId: 'doc-1', frameId: 0 }), { selector: '#submit', text: 'Submit' });
  assert.equal(refs.resolve(ref, { tabId: 8, documentId: 'doc-1', frameId: 0 }), null);
  assert.equal(refs.resolve(ref, { tabId: 7, documentId: 'doc-2', frameId: 0 }), null);
  assert.equal(refs.resolve(ref, { tabId: 7, documentId: 'doc-1', frameId: 1 }), null);
});

test('replacing or clearing a snapshot invalidates all previous references', async () => {
  const { createElementReferences } = await import('../../src/features/browser-agent/elementReferences.ts').catch(() => ({}));
  assert.equal(typeof createElementReferences, 'function');
  const scope = { tabId: 7, documentId: 'doc-1', frameId: 0 };
  const refs = createElementReferences(scope);
  const [oldRef] = refs.replace([{ selector: '#one', text: 'One' }]);
  const [newRef] = refs.replace([{ selector: '#two', text: 'Two' }]);
  assert.notEqual(oldRef, newRef);
  assert.equal(refs.resolve(oldRef, scope), null);
  assert.deepEqual(refs.resolve(newRef, scope), { selector: '#two', text: 'Two' });
  refs.clear();
  assert.equal(refs.resolve(newRef, scope), null);
});
