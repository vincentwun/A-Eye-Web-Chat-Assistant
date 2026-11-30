import { test, afterEach } from 'node:test';
import assert from 'node:assert/strict';
import { findElementsOnPage } from '../../src/features/browser-agent/getElement.ts';

afterEach(() => { delete globalThis.chrome; delete globalThis.document; delete globalThis.window; delete globalThis.KeyboardEvent; delete globalThis.CSS; });

test('element discovery returns page results and handles inaccessible tabs', async () => {
  globalThis.chrome = { tabs: { query: async () => [{ id: 1 }] }, runtime: {}, scripting: { executeScript: async () => [{ result: [{ selector: '#x', tagName: 'button', text: 'Go' }] }] } };
  assert.deepEqual(await findElementsOnPage(), { success: true, elements: [{ selector: '#x', tagName: 'button', text: 'Go' }] });
  chrome.tabs.query = async () => [];
  const failure = await findElementsOnPage();
  assert.equal(failure.success, false);
  assert.match(failure.error, /active tab/);
});
test('element discovery extracts visible actionable elements and ignores hidden or disabled targets', async () => {
  const body = { contains: () => true };
  const button = { tagName: 'BUTTON', id: 'send', children: [], parentElement: body, disabled: false,
    classList: [], getAttribute: name => name === 'aria-label' ? 'Send message' : null,
    getBoundingClientRect: () => ({ width: 100, height: 20 }) };
  const disabled = { ...button, id: 'disabled', disabled: true };
  const hidden = { ...button, id: 'hidden' };
  globalThis.CSS = { escape: value => value };
  globalThis.document = { body, querySelectorAll: selector => selector.startsWith('#') ? [button] : [button, disabled, hidden] };
  globalThis.window = { getComputedStyle: node => ({ display: node.id === 'hidden' ? 'none' : 'block', visibility: 'visible', opacity: '1' }) };
  globalThis.chrome = { tabs: { query: async () => [{ id: 1 }] }, runtime: {}, scripting: { executeScript: async ({ func }) => [{ result: (0, eval)(`(${func})`)() }] } };
  assert.deepEqual(await findElementsOnPage(), { success: true, elements: [{ tagName: 'button', selector: '#send', text: 'Send message' }] });
});

test('element discovery does not expose existing form values or editable content', async () => {
  const body = { contains: () => true };
  const make = (tagName, id, extra) => ({ tagName, id, children: [], parentElement: body, disabled: false,
    classList: [], getAttribute: () => null, getBoundingClientRect: () => ({ width: 100, height: 20 }), ...extra });
  const elements = [
    make('INPUT', 'password', { type: 'password', value: 'secret-password', placeholder: 'Password' }),
    make('TEXTAREA', 'notes', { value: 'private-notes', textContent: 'private-notes', placeholder: 'Notes' }),
    make('SELECT', 'account', { value: 'account-secret', options: [{ text: 'private-account' }], selectedIndex: 0, textContent: 'private-account' }),
    make('DIV', 'editor', { isContentEditable: true, textContent: 'private-draft' }),
  ];
  globalThis.CSS = { escape: value => value };
  globalThis.document = { body, querySelectorAll: selector => selector.startsWith('#') ? elements.filter(item => `#${item.id}` === selector) : elements };
  globalThis.window = { getComputedStyle: () => ({ display: 'block', visibility: 'visible', opacity: '1' }) };
  globalThis.chrome = { tabs: { query: async () => [{ id: 1 }] }, runtime: {}, scripting: { executeScript: async ({ func }) => [{ result: (0, eval)(`(${func})`)() }] } };
  const result = await findElementsOnPage();
  assert.equal(result.success, true);
  assert.equal(result.elements.length, 4);
  assert.doesNotMatch(JSON.stringify(result), /secret-password|private-notes|account-secret|private-account|private-draft/);
  assert.equal(result.elements[0].text, 'Password');
});

