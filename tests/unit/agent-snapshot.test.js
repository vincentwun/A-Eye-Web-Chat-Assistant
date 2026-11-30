import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';

test('snapshots hide input values, including values echoed in labels and titles', async () => {
  const { snapshotPage } = await import('../../src/features/browser-agent/agentSnapshot.ts').catch(() => ({}));
  assert.equal(typeof snapshotPage, 'function');
  const { window, document } = parseHTML('<html><head><title>Secret123 dashboard</title></head><body><input type="password" value="Secret123"><input value="private@example.com" aria-label="Account PRIVATE@EXAMPLE.COM"><div contenteditable="true">private note</div><button aria-label="Open Secret123">Open</button><button aria-label="private note">Search</button></body></html>');
  const oldDocument = globalThis.document;
  const oldWindow = globalThis.window;
  globalThis.document = document;
  globalThis.window = window;
  window.location = { origin: 'https://example.com' };
  window.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1' });
  for (const element of document.querySelectorAll('*')) element.getBoundingClientRect = () => ({ width: 10, height: 10 });
  try {
    const result = snapshotPage('task', 'https://example.com');
    const output = JSON.stringify(result);
    assert.doesNotMatch(output, /Secret123|private@example.com|private note/i);
    assert.equal(result.elements.some(element => element.role === 'password'), false);
    assert.equal(result.elements.length, 4);
  } finally {
    globalThis.document = oldDocument;
    globalThis.window = oldWindow;
  }
});

test('a snapshot refuses to inspect a document outside its authorized origin', async () => {
  const { snapshotPage } = await import('../../src/features/browser-agent/agentSnapshot.ts');
  const oldWindow = globalThis.window;
  globalThis.window = { location: { origin: 'https://other.example' } };
  try { assert.throws(() => snapshotPage('task', 'https://example.com'), /scope/i); }
  finally { globalThis.window = oldWindow; }
});

test('references stop working after a new snapshot or when the target changes', async () => {
  const { snapshotPage, interactWithReference } = await import('../../src/features/browser-agent/agentSnapshot.ts');
  assert.equal(typeof interactWithReference, 'function');
  const { window, document } = parseHTML('<html><body><button>Search</button></body></html>');
  const oldDocument = globalThis.document;
  const oldWindow = globalThis.window;
  globalThis.document = document;
  globalThis.window = window;
  window.location = { origin: 'https://example.com' };
  window.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1' });
  const button = document.querySelector('button');
  button.getBoundingClientRect = () => ({ width: 10, height: 10 });
  let clicks = 0;
  button.click = () => { clicks++; };
  try {
    const [old] = snapshotPage('task', 'https://example.com').elements;
    const [current] = snapshotPage('task', 'https://example.com').elements;
    assert.equal(interactWithReference('task', 'https://example.com', old.ref, 'click').ok, false);
    button.textContent = 'Delete';
    assert.equal(interactWithReference('task', 'https://example.com', current.ref, 'click').ok, false);
    assert.equal(clicks, 0);
  } finally { globalThis.document = oldDocument; globalThis.window = oldWindow; }
});

test('a snapshot for a new task invalidates references from an older task', async () => {
  const { snapshotPage, interactWithReference } = await import('../../src/features/browser-agent/agentSnapshot.ts');
  const { window, document } = parseHTML('<html><body><button>Open</button></body></html>');
  const oldDocument = globalThis.document;
  const oldWindow = globalThis.window;
  globalThis.document = document;
  globalThis.window = window;
  window.location = { origin: 'https://example.com', href: 'https://example.com/' };
  window.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1' });
  const button = document.querySelector('button');
  button.getBoundingClientRect = () => ({ width: 10, height: 10 });
  let clicks = 0;
  button.click = () => { clicks++; };
  try {
    const [old] = snapshotPage('old-task', 'https://example.com').elements;
    snapshotPage('new-task', 'https://example.com');
    assert.equal(interactWithReference('old-task', 'https://example.com', old.ref, 'click').ok, false);
    assert.equal(clicks, 0);
  } finally { globalThis.document = oldDocument; globalThis.window = oldWindow; }
});

test('typing replaces the value of a current editable reference without returning its content', async () => {
  const { snapshotPage, interactWithReference } = await import('../../src/features/browser-agent/agentSnapshot.ts');
  const { window, document } = parseHTML('<html><body><input type="text" value="old" aria-label="Search"></body></html>');
  const oldDocument = globalThis.document;
  const oldWindow = globalThis.window;
  globalThis.document = document;
  globalThis.window = window;
  window.location = { origin: 'https://example.com', href: 'https://example.com/' };
  window.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1' });
  const input = document.querySelector('input');
  input.getBoundingClientRect = () => ({ width: 10, height: 10 });
  try {
    const [target] = snapshotPage('task', 'https://example.com').elements;
    const result = interactWithReference('task', 'https://example.com', target.ref, 'type', 'new text');
    assert.deepEqual(result, { ok: true, data: { dispatched: true } });
    assert.equal(input.value, 'new text');
    assert.equal(interactWithReference('task', 'https://example.com', target.ref, 'type', 'again').ok, false);
  } finally { globalThis.document = oldDocument; globalThis.window = oldWindow; }
});

test('references expire when the page URL changes without replacing the document', async () => {
  const { snapshotPage, interactWithReference } = await import('../../src/features/browser-agent/agentSnapshot.ts');
  const { window, document } = parseHTML('<html><body><button>Continue</button></body></html>');
  const oldDocument = globalThis.document;
  const oldWindow = globalThis.window;
  globalThis.document = document;
  globalThis.window = window;
  window.location = { origin: 'https://example.com', href: 'https://example.com/one' };
  window.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1' });
  const button = document.querySelector('button');
  button.getBoundingClientRect = () => ({ width: 10, height: 10 });
  let clicks = 0;
  button.click = () => { clicks++; };
  try {
    const [target] = snapshotPage('task', 'https://example.com').elements;
    window.location.href = 'https://example.com/two';
    assert.equal(interactWithReference('task', 'https://example.com', target.ref, 'click').ok, false);
    assert.equal(clicks, 0);
  } finally { globalThis.document = oldDocument; globalThis.window = oldWindow; }
});

test('keypress permits only navigation keys on a current reference', async () => {
  const { snapshotPage, interactWithReference } = await import('../../src/features/browser-agent/agentSnapshot.ts');
  const { window, document } = parseHTML('<html><body><button>Next</button></body></html>');
  const oldDocument = globalThis.document;
  const oldWindow = globalThis.window;
  globalThis.document = document;
  globalThis.window = window;
  window.location = { origin: 'https://example.com', href: 'https://example.com/' };
  window.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1' });
  window.KeyboardEvent = class extends window.Event { constructor(type, options) { super(type, options); this.key = options.key; } };
  const button = document.querySelector('button');
  button.getBoundingClientRect = () => ({ width: 10, height: 10 });
  const keys = [];
  button.addEventListener('keydown', event => keys.push(event.key));
  try {
    const [target] = snapshotPage('task', 'https://example.com').elements;
    assert.equal(interactWithReference('task', 'https://example.com', target.ref, 'key', 'Enter').ok, false);
    assert.equal(interactWithReference('task', 'https://example.com', target.ref, 'key', 'ArrowDown').ok, true);
    assert.deepEqual(keys, ['ArrowDown']);
  } finally { globalThis.document = oldDocument; globalThis.window = oldWindow; }
});

test('a page with too many existing values is rejected instead of returning an incompletely redacted snapshot', async () => {
  const { snapshotPage } = await import('../../src/features/browser-agent/agentSnapshot.ts');
  const { window, document } = parseHTML(`<html><body>${'<input value="private">'.repeat(1001)}</body></html>`);
  const oldDocument = globalThis.document;
  const oldWindow = globalThis.window;
  globalThis.document = document;
  globalThis.window = window;
  window.location = { origin: 'https://example.com', href: 'https://example.com/' };
  try { assert.throws(() => snapshotPage('task', 'https://example.com'), /limit/i); }
  finally { globalThis.document = oldDocument; globalThis.window = oldWindow; }
});

test('typing stops if focusing changes the page URL', async () => {
  const { snapshotPage, interactWithReference } = await import('../../src/features/browser-agent/agentSnapshot.ts');
  const { window, document } = parseHTML('<html><body><input type="text" value="original"></body></html>');
  const oldDocument = globalThis.document;
  const oldWindow = globalThis.window;
  globalThis.document = document;
  globalThis.window = window;
  window.location = { origin: 'https://example.com', href: 'https://example.com/' };
  window.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1' });
  const input = document.querySelector('input');
  input.getBoundingClientRect = () => ({ width: 10, height: 10 });
  input.focus = () => { window.location.href = 'https://example.com/changed'; };
  try {
    const [target] = snapshotPage('task', 'https://example.com').elements;
    assert.equal(interactWithReference('task', 'https://example.com', target.ref, 'type', 'replacement').ok, false);
    assert.equal(input.value, 'original');
  } finally { globalThis.document = oldDocument; globalThis.window = oldWindow; }
});

test('snapshot labels do not expose hidden descendants of a button', async () => {
  const { snapshotPage } = await import('../../src/features/browser-agent/agentSnapshot.ts');
  const { window, document } = parseHTML('<html><body><button>Open<span style="display:none">hidden-secret</span></button></body></html>');
  const oldDocument = globalThis.document;
  const oldWindow = globalThis.window;
  globalThis.document = document;
  globalThis.window = window;
  window.location = { origin: 'https://example.com', href: 'https://example.com/' };
  window.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1' });
  document.querySelector('button').getBoundingClientRect = () => ({ width: 10, height: 10 });
  try { assert.doesNotMatch(JSON.stringify(snapshotPage('task', 'https://example.com')), /hidden-secret/); }
  finally { globalThis.document = oldDocument; globalThis.window = oldWindow; }
});

test('snapshots redact original value attributes even after an input value changes', async () => {
  const { snapshotPage } = await import('../../src/features/browser-agent/agentSnapshot.ts');
  const { window, document } = parseHTML('<html><body><input value="initial-secret"><button aria-label="initial-secret">Open</button></body></html>');
  const oldDocument = globalThis.document;
  const oldWindow = globalThis.window;
  globalThis.document = document;
  globalThis.window = window;
  window.location = { origin: 'https://example.com', href: 'https://example.com/' };
  window.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1' });
  for (const element of document.querySelectorAll('*')) element.getBoundingClientRect = () => ({ width: 10, height: 10 });
  const input = document.querySelector('input');
  Object.defineProperty(input, 'value', { value: 'new-value', configurable: true });
  try { assert.doesNotMatch(JSON.stringify(snapshotPage('task', 'https://example.com')), /initial-secret|new-value/); }
  finally { globalThis.document = oldDocument; globalThis.window = oldWindow; }
});

test('clicks reject form submissions that target another window', async () => {
  const { snapshotPage, interactWithReference } = await import('../../src/features/browser-agent/agentSnapshot.ts');
  const { window, document } = parseHTML('<html><body><form target="_blank"><button type="submit">Send</button></form></body></html>');
  const oldDocument = globalThis.document;
  const oldWindow = globalThis.window;
  globalThis.document = document;
  globalThis.window = window;
  window.location = { origin: 'https://example.com', href: 'https://example.com/' };
  window.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1' });
  const button = document.querySelector('button');
  button.getBoundingClientRect = () => ({ width: 10, height: 10 });
  let clicks = 0;
  button.click = () => { clicks++; };
  try {
    const [target] = snapshotPage('task', 'https://example.com').elements;
    assert.equal(interactWithReference('task', 'https://example.com', target.ref, 'click').ok, false);
    assert.equal(clicks, 0);
  } finally { globalThis.document = oldDocument; globalThis.window = oldWindow; }
});

test('relative links are checked against the document base URL', async () => {
  const { snapshotPage, interactWithReference } = await import('../../src/features/browser-agent/agentSnapshot.ts');
  const { window, document } = parseHTML('<html><body><a href="/send">Send</a></body></html>');
  Object.defineProperty(document, 'baseURI', { value: 'https://other.example/' });
  const oldDocument = globalThis.document;
  const oldWindow = globalThis.window;
  globalThis.document = document;
  globalThis.window = window;
  window.location = { origin: 'https://example.com', href: 'https://example.com/' };
  window.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1' });
  const link = document.querySelector('a');
  link.getBoundingClientRect = () => ({ width: 10, height: 10 });
  let clicks = 0;
  link.click = () => { clicks++; };
  try {
    const [target] = snapshotPage('task', 'https://example.com').elements;
    assert.equal(interactWithReference('task', 'https://example.com', target.ref, 'click').ok, false);
    assert.equal(clicks, 0);
  } finally { globalThis.document = oldDocument; globalThis.window = oldWindow; }
});

test('snapshot labels redact obvious payment numbers and credential strings even without input fields', async () => {
  const { snapshotPage } = await import('../../src/features/browser-agent/agentSnapshot.ts');
  const { window, document } = parseHTML('<html><body><button aria-label="Card 4111 1111 1111 1111">Pay</button><button aria-label="token=abc123secret">Open</button></body></html>');
  const oldDocument = globalThis.document;
  const oldWindow = globalThis.window;
  globalThis.document = document;
  globalThis.window = window;
  window.location = { origin: 'https://example.com', href: 'https://example.com/' };
  window.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1' });
  for (const element of document.querySelectorAll('*')) element.getBoundingClientRect = () => ({ width: 10, height: 10 });
  try { assert.doesNotMatch(JSON.stringify(snapshotPage('task', 'https://example.com')), /4111 1111 1111 1111|abc123secret/); }
  finally { globalThis.document = oldDocument; globalThis.window = oldWindow; }
});

test('reading a page returns bounded visible text with form values and hidden text removed', async () => {
  const { snapshotPage } = await import('../../src/features/browser-agent/agentSnapshot.ts');
  const { window, document } = parseHTML('<html><head><title>Articles</title></head><body><p>Visible article.</p><p hidden>hidden-secret</p><input value="private-note"><p>private-note</p></body></html>');
  const oldDocument = globalThis.document;
  const oldWindow = globalThis.window;
  globalThis.document = document;
  globalThis.window = window;
  window.location = { origin: 'https://example.com', href: 'https://example.com/' };
  window.getComputedStyle = () => ({ display: 'block', visibility: 'visible', opacity: '1' });
  try {
    const result = snapshotPage('task', 'https://example.com', 'read');
    assert.match(result.text, /Visible article/);
    assert.doesNotMatch(JSON.stringify(result), /hidden-secret|private-note/);
    assert.ok(result.text.length <= 12000);
  } finally { globalThis.document = oldDocument; globalThis.window = oldWindow; }
});
