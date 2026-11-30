export class ExecutionQueueError extends Error {
  code: 'BUDGET_EXHAUSTED' | 'CANCELLED' | 'TIMEOUT';
  constructor(code: 'BUDGET_EXHAUSTED' | 'CANCELLED' | 'TIMEOUT', message: string) { super(message); this.code = code; }
}

export function createExecutionQueue(options: { limit?: number; signal?: AbortSignal; timeoutMs?: number } = {}) {
  let count = 0;
  let timedOut = false;
  let previous: Promise<unknown> = Promise.resolve();
  return function run<T>(operation: () => Promise<T>): Promise<T> {
    if (count >= (options.limit ?? 20)) return Promise.reject(new ExecutionQueueError('BUDGET_EXHAUSTED', 'Tool invocation budget exhausted.'));
    count++;
    const next = previous.then(async () => {
      if (timedOut) throw new ExecutionQueueError('TIMEOUT', 'A previous operation timed out; the task was stopped.');
      if (options.signal?.aborted) throw new ExecutionQueueError('CANCELLED', 'Task cancelled.');
      let timer: ReturnType<typeof setTimeout> | undefined;
      let onAbort: (() => void) | undefined;
      try {
        return await Promise.race([
          operation(),
          new Promise<never>((_, reject) => {
            onAbort = () => reject(new ExecutionQueueError('CANCELLED', 'Task cancelled.'));
            options.signal?.addEventListener('abort', onAbort, { once: true });
            if (options.signal?.aborted) onAbort();
          }),
          new Promise<never>((_, reject) => {
            timer = setTimeout(() => {
              timedOut = true;
              reject(new ExecutionQueueError('TIMEOUT', 'The operation timed out; the task was stopped.'));
            }, options.timeoutMs ?? 15_000);
          }),
        ]);
      } finally {
        clearTimeout(timer);
        if (onAbort) options.signal?.removeEventListener('abort', onAbort);
      }
    });
    previous = next.catch(() => undefined);
    return next;
  };
}
