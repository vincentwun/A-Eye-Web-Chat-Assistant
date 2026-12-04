import { z } from 'zod';
import { tabScope } from '../features/browser-agent/tabScope.ts';
import { navigateBoundTab } from '../features/browser-agent/boundNavigation.ts';
import { createExecutionQueue, ExecutionQueueError } from '../features/browser-agent/executionQueue.ts';
import { snapshotPage, interactWithReference } from '../features/browser-agent/agentSnapshot.ts';

const originSchema = z.string().max(2048).refine(value => {
  try { const url = new URL(value); return ['http:', 'https:'].includes(url.protocol) && !url.username && !url.password && url.origin === value; }
  catch { return false; }
});
const start = z.object({ type: z.literal('agentStart'), tabId: z.number().int().positive(), allowedOrigins: z.array(originSchema).max(5).optional() }).strict();
const cancel = z.object({ type: z.literal('agentCancel'), taskId: z.string().uuid() }).strict();
const execute = z.discriminatedUnion('tool', [
  z.object({ type: z.literal('agentExecute'), taskId: z.string().uuid(), tool: z.literal('browser_navigate'), input: z.object({ url: z.string().min(1).max(2048) }).strict() }).strict(),
  z.object({ type: z.literal('agentExecute'), taskId: z.string().uuid(), tool: z.literal('browser_snapshot'), input: z.object({}).strict() }).strict(),
  z.object({ type: z.literal('agentExecute'), taskId: z.string().uuid(), tool: z.literal('browser_read_page'), input: z.object({}).strict() }).strict(),
  z.object({ type: z.literal('agentExecute'), taskId: z.string().uuid(), tool: z.literal('browser_click'), input: z.object({ ref: z.string().min(1).max(128) }).strict() }).strict(),
  z.object({ type: z.literal('agentExecute'), taskId: z.string().uuid(), tool: z.literal('browser_type'), input: z.object({ ref: z.string().min(1).max(128), text: z.string().max(10000) }).strict() }).strict(),
  z.object({ type: z.literal('agentExecute'), taskId: z.string().uuid(), tool: z.literal('browser_press_key'), input: z.object({ ref: z.string().min(1).max(128), key: z.enum(['Tab', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']) }).strict() }).strict(),
]);
const snapshot = z.object({ title: z.string().max(200), elements: z.array(z.object({ ref: z.string().min(1).max(128), role: z.string().max(80), name: z.string().max(200) }).strict()).max(100) }).strict();
const page = z.object({ title: z.string().max(200), text: z.string().max(12000) }).strict();
const interaction = z.union([z.object({ ok: z.literal(true), data: z.object({ dispatched: z.literal(true) }).strict() }).strict(), z.object({ ok: z.literal(false), code: z.string().max(80), message: z.string().max(200), retryable: z.boolean() }).strict()]);
const failure = (code: string, message: string) => ({ ok: false as const, code, message, retryable: false });

type Tabs = { get(id: number): Promise<{ id?: number; url?: string; status?: string }>; update(id: number, changes: { url: string }): Promise<unknown> };
type Task = { tabId: number; origin: string; allowedOrigins: string[]; documentId?: string; controller: AbortController; run: ReturnType<typeof createExecutionQueue>; timer: ReturnType<typeof setTimeout>; pending: number; active: number; failures: number; closed: boolean };

export function createAgentDispatcher(options: { extensionId: string; sidePanelUrl: string; tabs: Tabs; scripting?: Pick<typeof chrome.scripting, 'executeScript'>; taskTimeoutMs?: number; operationTimeoutMs?: number }) {
  const tasks = new Map<string, Task>();
  const busy = new Set<number>();
  const release = (id: string, task: Task) => {
    if (task.closed && task.pending === 0 && task.active === 0) { tasks.delete(id); busy.delete(task.tabId); }
  };
  const close = (id: string, task: Task, abort = true) => {
    task.closed = true;
    if (abort) task.controller.abort();
    clearTimeout(task.timer);
    release(id, task);
  };
  return async (request: unknown, sender: { id?: string; url?: string; tab?: unknown }) => {
    if (sender.id !== options.extensionId || sender.url !== options.sidePanelUrl || sender.tab) return failure('UNTRUSTED_SENDER', 'The sender is not authorized.');
    const opening = start.safeParse(request);
    if (opening.success) {
      const { tabId } = opening.data;
      if (busy.has(tabId)) return failure('TAB_BUSY', 'Another task is using this tab.');
      busy.add(tabId);
      try {
        const tab = await createExecutionQueue({ timeoutMs: options.operationTimeoutMs })(() => options.tabs.get(tabId));
        const scope = tabScope(tab.url ?? '');
        if (tab.id !== tabId || !scope) throw new Error('Invalid tab');
        const taskId = crypto.randomUUID();
        const controller = new AbortController();
        const task: Task = { tabId, origin: scope, allowedOrigins: [...new Set([...(scope.startsWith('http') ? [scope] : []), ...(opening.data.allowedOrigins || [])])], controller, run: createExecutionQueue({ signal: controller.signal, timeoutMs: options.operationTimeoutMs }), pending: 0, active: 0, failures: 0, closed: false, timer: setTimeout(() => close(taskId, task), options.taskTimeoutMs ?? 120_000) };
        tasks.set(taskId, task);
        return { ok: true as const, data: { taskId, tabId, origin: scope } };
      } catch (error) {
        busy.delete(tabId);
        if (error instanceof ExecutionQueueError) return failure(error.code, error.message);
        return failure('INVALID_TAB', 'The tab is unavailable or cannot be authorized.');
      }
    }
    const cancellation = cancel.safeParse(request);
    if (cancellation.success) {
      const task = tasks.get(cancellation.data.taskId);
      if (!task || task.closed) return failure('TASK_NOT_FOUND', 'The task is no longer available.');
      close(cancellation.data.taskId, task);
      return { ok: true as const, data: {} };
    }
    const action = execute.safeParse(request);
    if (!action.success) return failure('INVALID_INPUT', 'The request is invalid or unsupported.');
    const { taskId } = action.data;
    const task = tasks.get(taskId);
    if (!task || task.closed) return failure('TASK_NOT_FOUND', 'The task is no longer available.');
    task.pending++;
    try {
      return await task.run(async () => {
        if (task.closed) return failure('TASK_NOT_FOUND', 'The task is no longer available.');
        const failed = (code: string, message: string) => {
          if (++task.failures >= 3) close(taskId, task, false);
          return failure(code, message);
        };
        task.active++;
        try {
          let result;
          if (action.data.tool === 'browser_navigate') {
            task.documentId = undefined;
            result = await navigateBoundTab({ tabId: task.tabId, origin: task.origin, allowedOrigins: task.allowedOrigins, signal: task.controller.signal }, action.data.input.url, options.tabs);
            if (result.ok) task.origin = new URL(result.data.url).origin;
          } else if (action.data.tool === 'browser_snapshot' || action.data.tool === 'browser_read_page') {
            task.documentId = undefined;
            const tab = await options.tabs.get(task.tabId);
            if (task.controller.signal.aborted) return failure('CANCELLED', 'Task cancelled.');
            if (tab.id !== task.tabId || !tab.url || new URL(tab.url).origin !== task.origin) { close(taskId, task, false); return failure('SCOPE_CHANGED', 'The tab left the authorized scope.'); }
            const captures = await options.scripting?.executeScript({ target: { tabId: task.tabId, frameIds: [0] }, func: snapshotPage, args: [taskId, task.origin, action.data.tool === 'browser_read_page' ? 'read' : 'snapshot'], world: 'ISOLATED' });
            if (task.controller.signal.aborted) return failure('CANCELLED', 'Task cancelled.');
            const current = await options.tabs.get(task.tabId);
            if (current.id !== task.tabId || !current.url || new URL(current.url).origin !== task.origin) { close(taskId, task, false); return failure('SCOPE_CHANGED', 'The tab left the authorized scope.'); }
            const capture = captures?.[0];
            const data = (action.data.tool === 'browser_read_page' ? page : snapshot).safeParse(capture?.result);
            if (captures?.length !== 1 || capture?.frameId !== 0 || !capture.documentId || !data.success) return failed('SNAPSHOT_FAILED', 'The page snapshot could not be verified.');
            task.documentId = capture.documentId;
            result = { ok: true as const, data: data.data };
          } else {
            const documentId = task.documentId;
            task.documentId = undefined;
            if (!documentId) return failed('STALE_REFERENCE', 'Take a new snapshot before interacting.');
            const tab = await options.tabs.get(task.tabId);
            if (task.controller.signal.aborted) return failure('CANCELLED', 'Task cancelled.');
            if (tab.id !== task.tabId || !tab.url || new URL(tab.url).origin !== task.origin) { close(taskId, task, false); return failure('SCOPE_CHANGED', 'The tab left the authorized scope.'); }
            const operation = action.data.tool === 'browser_type' ? 'type' : action.data.tool === 'browser_press_key' ? 'key' : 'click';
            const value = action.data.tool === 'browser_type' ? action.data.input.text : action.data.tool === 'browser_press_key' ? action.data.input.key : '';
            const captures = await options.scripting?.executeScript({ target: { tabId: task.tabId, documentIds: [documentId] }, func: interactWithReference, args: [taskId, task.origin, action.data.input.ref, operation, value], world: 'ISOLATED' });
            if (task.controller.signal.aborted) return failure('CANCELLED', 'Task cancelled.');
            const capture = captures?.[0];
            const data = interaction.safeParse(capture?.result);
            if (captures?.length !== 1 || capture?.frameId !== 0 || capture.documentId !== documentId || !data.success) { close(taskId, task, false); return failure('ACTION_UNVERIFIED', 'The interaction result could not be verified.'); }
            result = data.data;
          }
          task.failures = result.ok ? 0 : task.failures + 1;
          if (!result.ok && (task.failures >= 3 || ['SCOPE_CHANGED', 'NAVIGATION_FAILED', 'NAVIGATION_UNVERIFIED'].includes(result.code))) close(taskId, task, false);
          return result;
        }
        finally { task.active--; release(taskId, task); }
      });
    } catch (error) {
      if (error instanceof ExecutionQueueError) {
        if (error.code === 'TIMEOUT') close(taskId, task);
        return failure(error.code, error.message);
      }
      close(taskId, task);
      return failure('ACTION_FAILED', 'The operation could not be completed.');
    } finally {
      task.pending--;
      release(taskId, task);
    }
  };
}
