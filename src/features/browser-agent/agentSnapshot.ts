// This function is serialized by chrome.scripting and runs in the isolated world.
export function snapshotPage(taskId: string, origin: string, mode: 'snapshot' | 'read' = 'snapshot') {
  if (window.location.origin !== origin) throw new Error('The document is outside the authorized scope.');
  const fields = document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>('input, textarea, select');
  const editables = document.querySelectorAll<HTMLElement>('[contenteditable="true"]');
  if (fields.length + editables.length > 1000) throw new Error('Snapshot field limit exceeded.');
  const values = [
    ...Array.from(fields).map(element => element.value),
    ...Array.from(fields).map(element => element.getAttribute('value') || ''),
    ...Array.from(fields).filter(element => element.tagName === 'TEXTAREA').map(element => element.textContent || ''),
    ...Array.from(editables).map(element => element.textContent || ''),
  ].map(value => (value || '').replace(/\s+/g, ' ').trim()).filter(Boolean);
  if (values.some(value => value.length > 10000)) throw new Error('Snapshot value limit exceeded.');
  const sanitize = (value: string, limit: number) => {
    if (value.length > 10000) return '';
    let text = value.replace(/\s+/g, ' ').trim();
    for (const secret of values) text = text.replace(new RegExp(secret.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '[redacted]');
    text = text.replace(/\b(?:\d[ -]*?){13,19}\b/g, '[redacted]');
    text = text.replace(/\b(?:token|password|passwd|secret|api[_ -]?key|authorization|cookie)\s*[:=]\s*[^\s,;]+/gi, '[redacted]');
    text = text.replace(/\bbearer\s+[^\s,;]+/gi, '[redacted]');
    return text.slice(0, limit);
  };
  const visibleText = (root: HTMLElement) => {
    let visited = 0;
    const read = (node: Node): string => {
      if (++visited > 200) return '';
      if (node.nodeType === 3) return node.textContent || '';
      if (node.nodeType !== 1) return '';
      const child = node as HTMLElement;
      if (child.hidden || child.getAttribute('aria-hidden') === 'true' || child.style?.display === 'none' || child.style?.visibility === 'hidden' || ['INPUT', 'TEXTAREA', 'SELECT', 'SCRIPT', 'STYLE', 'NOSCRIPT'].includes(child.tagName) || child.getAttribute('contenteditable') === 'true') return '';
      const style = window.getComputedStyle(child);
      if (style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) === 0) return '';
      return Array.from(child.childNodes, read).join(' ');
    };
    return read(root);
  };
  if (mode === 'read') return { title: sanitize(document.title || '', 200), text: sanitize(document.body ? visibleText(document.body) : '', 12000) };
  const state = globalThis as typeof globalThis & { __aEyeSnapshots?: Map<string, Map<string, { element: Element; identity: string; url: string }>> };
  state.__aEyeSnapshots ??= new Map();
  const references = new Map<string, { element: Element; identity: string; url: string }>();
  state.__aEyeSnapshots.clear();
  state.__aEyeSnapshots.set(taskId, references);
  const elements: Array<{ ref: string; role: string; name: string }> = [];
  const candidates = document.querySelectorAll<HTMLElement>('a[href], button, input, textarea, select, [role="button"], [role="link"], [role="textbox"], [contenteditable="true"]');
  for (const element of candidates) {
    if (elements.length >= 100) break;
    const input = element as HTMLInputElement;
    const type = (input.type || '').toLowerCase();
    const autoComplete = (element.getAttribute('autocomplete') || '').toLowerCase();
    if (['password', 'hidden', 'file'].includes(type) || /(?:^|\s)(?:cc-|current-password|new-password|one-time-code)/.test(autoComplete)) continue;
    if (input.disabled || element.getAttribute('aria-disabled') === 'true') continue;
    const style = window.getComputedStyle(element);
    const rect = element.getBoundingClientRect();
    if (style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) === 0 || rect.width <= 0 || rect.height <= 0) continue;
    const tag = element.tagName.toLowerCase();
    const role = tag === 'input' ? 'input' : tag === 'textarea' ? 'textbox' : tag === 'select' ? 'select' : tag === 'a' ? 'link' : tag === 'button' ? 'button' : (element.getAttribute('role') || 'textbox');
    const editable = ['input', 'textarea', 'select'].includes(tag) || element.isContentEditable || element.getAttribute('contenteditable') === 'true';
    const name = element.getAttribute('aria-label') || element.getAttribute('title') || (editable ? element.getAttribute('placeholder') : visibleText(element)) || '';
    const ref = crypto.randomUUID();
    const identity = JSON.stringify([element.tagName, ...['type', 'role', 'href', 'name', 'aria-label', 'title', 'target', 'formaction'].map(key => element.getAttribute(key)), editable ? '' : (element.textContent || '').slice(0, 1000)]);
    references.set(ref, { element, identity, url: window.location.href });
    elements.push({ ref, role, name: sanitize(name, 200) });
  }
  return { title: sanitize(document.title || '', 200), elements };
}

// This function is serialized by chrome.scripting and runs in the isolated world.
export function interactWithReference(taskId: string, origin: string, ref: string, operation: 'click' | 'type' | 'key', text = '') {
  const fail = () => ({ ok: false as const, code: 'STALE_REFERENCE', message: 'The element is no longer valid; take a new snapshot.', retryable: false });
  if (window.location.origin !== origin) return fail();
  const state = globalThis as typeof globalThis & { __aEyeSnapshots?: Map<string, Map<string, { element: Element; identity: string; url: string }>> };
  const references = state.__aEyeSnapshots?.get(taskId);
  const target = references?.get(ref);
  if (!target || target.url !== window.location.href || !document.contains(target.element)) return fail();
  const element = target.element as HTMLElement & HTMLInputElement;
  const tag = element.tagName.toLowerCase();
  const editable = ['input', 'textarea', 'select'].includes(tag) || element.isContentEditable || element.getAttribute('contenteditable') === 'true';
  const identity = JSON.stringify([element.tagName, ...['type', 'role', 'href', 'name', 'aria-label', 'title', 'target', 'formaction'].map(key => element.getAttribute(key)), editable ? '' : (element.textContent || '').slice(0, 1000)]);
  const style = window.getComputedStyle(element);
  const rect = element.getBoundingClientRect();
  if (identity !== target.identity || element.disabled || element.getAttribute('aria-disabled') === 'true' || style.display === 'none' || style.visibility !== 'visible' || Number(style.opacity) === 0 || rect.width <= 0 || rect.height <= 0) return fail();
  const link = element.closest('a[href]');
  const form = element.form || element.closest('form');
  try {
    if (link && (new URL(link.getAttribute('href') || '', document.baseURI || window.location.href).origin !== origin || (link.getAttribute('target') || '_self').toLowerCase() !== '_self')) return fail();
    const destination = element.getAttribute('formaction') || form?.getAttribute('action');
    if (destination && new URL(destination, document.baseURI || window.location.href).origin !== origin) return fail();
    const formTarget = element.getAttribute('formtarget') || form?.getAttribute('target') || '_self';
    if (formTarget.toLowerCase() !== '_self') return fail();
  } catch { return fail(); }
  if (operation === 'key') {
    if (!['Tab', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(text)) return fail();
    references?.clear();
    element.focus();
    if (window.location.href !== target.url || !document.contains(element)) return fail();
    element.dispatchEvent(new window.KeyboardEvent('keydown', { key: text, code: text, bubbles: true, cancelable: true }));
    element.dispatchEvent(new window.KeyboardEvent('keyup', { key: text, code: text, bubbles: true, cancelable: true }));
    return { ok: true as const, data: { dispatched: true as const } };
  }
  if (operation === 'type') {
    if (typeof text !== 'string' || text.length > 10000 || element.readOnly || !(element.isContentEditable || tag === 'textarea' || (tag === 'input' && ['text', 'search', 'email', 'url', 'tel'].includes((element.type || 'text').toLowerCase())))) return fail();
    references?.clear();
    element.focus();
    if (window.location.href !== target.url || !document.contains(element)) return fail();
    if (element.isContentEditable) element.textContent = text;
    else element.value = text;
    element.dispatchEvent(new window.Event('input', { bubbles: true }));
    element.dispatchEvent(new window.Event('change', { bubbles: true }));
    return { ok: true as const, data: { dispatched: true as const } };
  }
  if (operation !== 'click') return fail();
  references?.clear();
  element.click();
  return { ok: true as const, data: { dispatched: true as const } };
}
