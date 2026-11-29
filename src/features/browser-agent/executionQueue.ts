export class ExecutionQueueError extends Error {
  code: 'BUDGET_EXHAUSTED' | 'CANCELLED';
  constructor(code: 'BUDGET_EXHAUSTED' | 'CANCELLED', message: string) { super(message); this.code = code; }
}

export function createExecutionQueue(options: { limit?: number; signal?: AbortSignal } = {}) {
  let count = 0;
  let previous: Promise<unknown> = Promise.resolve();
  return function run<T>(operation: () => Promise<T>): Promise<T> {
    if (count >= (options.limit ?? 20)) return Promise.reject(new ExecutionQueueError('BUDGET_EXHAUSTED', 'Tool invocation budget exhausted.'));
    count++;
    const next = previous.then(() => {
      if (options.signal?.aborted) throw new ExecutionQueueError('CANCELLED', 'Task cancelled.');
      return operation();
    });
    previous = next.catch(() => undefined);
    return next;
  };
}
