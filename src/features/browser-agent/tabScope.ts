/** Bind ordinary pages by origin and supported blank pages by their exact URL. */
export function tabScope(value: string): string | null {
  try {
    const url = new URL(value);
    if (['http:', 'https:'].includes(url.protocol) && !url.username && !url.password) return url.origin;
    if (['chrome://newtab/', 'chrome://new-tab-page/', 'about:blank'].includes(url.href)) return url.href;
  } catch { /* Invalid URLs cannot be bound. */ }
  return null;
}
