import { z } from 'zod';

const taskResult = z.object({ ok: z.literal(true), data: z.object({ taskId: z.string().min(1), tabId: z.number().int(), origin: z.string() }) });
const failure = (code: string, message: string) => ({ ok: false as const, code, message, retryable: false });
const navigationResult = z.union([z.object({ ok: z.literal(true), data: z.object({ url: z.string() }) }), z.object({ ok: z.literal(false), code: z.string(), message: z.string(), retryable: z.boolean() })]);

export function userRequestedOrigins(text: string) {
  const origins = new Set<string>();
  for (const match of text.matchAll(/https?:\/\/[^\s<>"'`]+|(?<![\w@./:-])(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,63}(?::\d{1,5})?(?:\/[^\s<>"'`]*)?/gi)) {
    try {
      const target = match[0].replace(/[.,;!?\])}]+$/, '');
      const bareDomain = !/^https?:\/\//i.test(target);
      const url = new URL(bareDomain ? `https://${target}` : target);
      if (!url.username && !url.password && ['http:', 'https:'].includes(url.protocol)) {
        origins.add(url.origin);
        if (bareDomain && !url.hostname.startsWith('www.') && origins.size < 5) {
          url.hostname = `www.${url.hostname}`;
          origins.add(url.origin);
        }
      }
    } catch { /* Ignore malformed URLs. */ }
    if (origins.size >= 5) break;
  }
  if (/(?<![\w@./-])(?:hko|hong kong observatory)(?![\w@.-])/i.test(text)) {
    for (const origin of ['https://hko.gov.hk', 'https://www.hko.gov.hk']) {
      if (origins.size < 5) origins.add(origin);
    }
  }
  return [...origins];
}

export function createAgentBrowserExecutor(options: {
  tabId: number;
  origin: string;
  allowedOrigins?: string[];
  sendMessage: (message: Record<string, unknown>) => Promise<unknown>;
  signal?: AbortSignal;
  onProgress?: (tool: string) => void;
  onFailure?: (tool: string, code: string) => void;
}) {
  let taskId: string | undefined;
  let start: Promise<boolean> | undefined;
  let closed = false;
  const close = async () => {
    closed = true;
    if (start) await start.catch(() => false);
    if (taskId) {
      const id = taskId;
      taskId = undefined;
      await options.sendMessage({ type: 'agentCancel', taskId: id }).catch(() => undefined);
    }
  };
  options.signal?.addEventListener('abort', () => { void close(); }, { once: true });
  const invoke = async (tool: string, input: Record<string, unknown>) => {
    if (closed || options.signal?.aborted) return failure('CANCELLED', 'Task cancelled.');
    try {
      start ??= (async () => {
        const result = taskResult.safeParse(await options.sendMessage({ type: 'agentStart', tabId: options.tabId, allowedOrigins: options.allowedOrigins || [] }));
        if (!result.success) return false;
        taskId = result.data.data.taskId;
        return result.data.data.tabId === options.tabId && result.data.data.origin === options.origin;
      })();
      const valid = await start;
      if (closed || options.signal?.aborted) return failure('CANCELLED', 'Task cancelled.');
      if (!valid || !taskId) return failure('SCOPE_CHANGED', 'The selected tab is unavailable or changed origin.');
      options.onProgress?.(tool);
      const result = await options.sendMessage({ type: 'agentExecute', taskId, tool, input });
      if (result && typeof result === 'object' && 'ok' in result && result.ok === false) {
        const code = 'code' in result && typeof result.code === 'string' ? result.code : 'ACTION_FAILED';
        options.onFailure?.(tool, code);
      }
      return result;
    } catch {
      return failure('DISPATCH_FAILED', 'The browser request could not be completed.');
    }
  };
  return {
    navigate: async (url: string) => {
      const result = navigationResult.safeParse(await invoke('browser_navigate', { url }));
      return result.success ? result.data : failure('INVALID_RESULT', 'The navigation result could not be verified.');
    },
    snapshot: () => invoke('browser_snapshot', {}),
    readPage: () => invoke('browser_read_page', {}),
    click: (ref: string) => invoke('browser_click', { ref }),
    type: (ref: string, text: string) => invoke('browser_type', { ref, text }),
    pressKey: (key: string, ref?: string) => ref ? invoke('browser_press_key', { key, ref }) : Promise.resolve(failure('INVALID_INPUT', 'A current element reference is required.')),
    close,
  };
}
