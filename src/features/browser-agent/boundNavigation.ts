import { tabScope } from './tabScope.ts';

type Tab = { id?: number; url?: string; status?: string };
type Tabs = { get(id: number): Promise<Tab>; update(id: number, changes: { url: string }): Promise<unknown> };

export async function navigateBoundTab(
  task: { tabId: number; origin: string; allowedOrigins?: string[]; signal?: AbortSignal },
  target: string,
  tabs: Tabs = chrome.tabs,
  options: { timeoutMs?: number; pollMs?: number } = {},
) {
  const failure = (code: string, message: string) => ({ ok: false as const, code, message, retryable: false });
  try {
    const url = new URL(target);
    if (!Number.isInteger(task.tabId) || task.tabId <= 0 || !['http:', 'https:'].includes(url.protocol) || url.username || url.password || !(task.allowedOrigins ?? [task.origin]).includes(url.origin)) {
      return failure('SCOPE_REJECTED', 'Navigation is outside the authorized scope.');
    }
    if (task.signal?.aborted) return failure('CANCELLED', 'Task cancelled.');
    const before = await tabs.get(task.tabId);
    if (before.id !== task.tabId || !before.url || tabScope(before.url) !== task.origin) {
      return failure('SCOPE_CHANGED', 'The authorized tab is no longer in scope.');
    }
    if (task.signal?.aborted) return failure('CANCELLED', 'Task cancelled.');
    await tabs.update(task.tabId, { url: url.href });
    const deadline = Date.now() + (options.timeoutMs ?? 15_000);
    let sawLoading = false;
    do {
      if (task.signal?.aborted) return failure('CANCELLED', 'Task cancelled.');
      const after = await tabs.get(task.tabId);
      if (after.id !== task.tabId || !after.url || (!(task.allowedOrigins ?? [task.origin]).includes(new URL(after.url).origin) && after.url !== before.url)) {
        return failure('SCOPE_CHANGED', 'The tab left the authorized scope.');
      }
      if (after.status === 'loading') sawLoading = true;
      if (after.status === 'complete' && (after.url !== before.url || (url.href === before.url && sawLoading)) && (task.allowedOrigins ?? [task.origin]).includes(new URL(after.url).origin)) {
        return { ok: true as const, data: { url: after.url } };
      }
      if (Date.now() >= deadline) break;
      await new Promise(resolve => setTimeout(resolve, Math.min(options.pollMs ?? 100, Math.max(0, deadline - Date.now()))));
    } while (Date.now() <= deadline);
    return failure('NAVIGATION_UNVERIFIED', 'Navigation was dispatched but its final state could not be verified.');
  } catch {
    return failure('NAVIGATION_FAILED', 'Navigation could not be completed.');
  }
}
