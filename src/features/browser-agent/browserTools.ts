import { tool } from 'ai';
import { z } from 'zod';
import { createExecutionQueue, ExecutionQueueError } from './executionQueue.ts';

type NavigationResult =
  | { ok: true; data: { url: string } }
  | { ok: false; code: string; message: string; retryable: boolean };

const navigationInput = z.object({ url: z.string().min(1).max(2048) }).strict();
const emptyInput = z.object({}).strict();
const toolFailure = z.object({ ok: z.literal(false), code: z.string().max(80), message: z.string().max(200), retryable: z.boolean() }).strict();
const snapshotData = z.object({ title: z.string().max(200), elements: z.array(z.object({ ref: z.string().min(1).max(128), role: z.string().max(80), name: z.string().max(200) }).strict()).max(100) }).strict();
const pageData = z.object({ title: z.string().max(200), text: z.string().max(12000) }).strict();
const refInput = z.string().min(1).max(128);
const clickInput = z.object({ ref: refInput }).strict();
const typeInput = z.object({ ref: refInput, text: z.string().max(10000) }).strict();
const keyInput = z.object({ key: z.enum(['Tab', 'Escape', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']), ref: refInput.optional() }).strict();
const interactionResult = z.union([z.object({ ok: z.literal(true), data: z.object({ dispatched: z.literal(true) }).strict() }).strict(), toolFailure]);

export function createBrowserTools(executor: {
  navigate(url: string): Promise<NavigationResult>;
  snapshot?: () => Promise<unknown>;
  readPage?: () => Promise<unknown>;
  click?: (ref: string) => Promise<unknown>;
  type?: (ref: string, text: string) => Promise<unknown>;
  pressKey?: (key: string, ref?: string) => Promise<unknown>;
}, options: { limit?: number; signal?: AbortSignal } = {}) {
  const run = createExecutionQueue(options);
  const interact = async <T>(input: unknown, schema: z.ZodType<T>, operation: (value: T) => Promise<unknown>) => {
    try {
      return await run(async () => {
        const parsed = schema.safeParse(input);
        if (!parsed.success) return { ok: false as const, code: 'INVALID_INPUT', message: 'Invalid interaction arguments.', retryable: false };
        const result = interactionResult.safeParse(await operation(parsed.data));
        return result.success ? result.data : { ok: false as const, code: 'INVALID_RESULT', message: 'The interaction result could not be safely returned.', retryable: false };
      });
    } catch (error) {
      if (error instanceof ExecutionQueueError) return { ok: false as const, code: error.code, message: error.message, retryable: false };
      return { ok: false as const, code: 'ACTION_FAILED', message: 'The interaction could not be completed.', retryable: false };
    }
  };
  const readTool = (description: string, operation: () => Promise<unknown>, dataSchema: typeof snapshotData | typeof pageData) => tool({
    description,
    inputSchema: emptyInput,
    execute: async (input) => {
      try {
        return await run(async () => {
          if (!emptyInput.safeParse(input).success) return { ok: false as const, code: 'INVALID_INPUT', message: 'No arguments are accepted.', retryable: false };
          const result = z.union([z.object({ ok: z.literal(true), data: dataSchema }).strict(), toolFailure]).safeParse(await operation());
          return result.success ? result.data : { ok: false as const, code: 'INVALID_RESULT', message: 'The page result could not be safely returned.', retryable: false };
        });
      } catch (error) {
        if (error instanceof ExecutionQueueError) return { ok: false as const, code: error.code, message: error.message, retryable: false };
        return { ok: false as const, code: 'READ_FAILED', message: 'The page could not be read.', retryable: false };
      }
    },
  });
  return {
    ...(executor.snapshot ? { browser_snapshot: readTool('Inspect the authorized page and obtain current interactive element references.', executor.snapshot, snapshotData) } : {}),
    ...(executor.readPage ? { browser_read_page: readTool('Read bounded page text when the user asks about the page.', executor.readPage, pageData) } : {}),
    ...(executor.click ? { browser_click: tool({ description: 'Click a current element reference after authorization; verify the outcome separately.', inputSchema: clickInput, execute: input => interact(input, clickInput, value => executor.click!(value.ref)) }) } : {}),
    ...(executor.type ? { browser_type: tool({ description: 'Replace text in a writable element identified by a current reference.', inputSchema: typeInput, execute: input => interact(input, typeInput, value => executor.type!(value.ref, value.text)) }) } : {}),
    ...(executor.pressKey ? { browser_press_key: tool({ description: 'Send a supported navigation key to the intended target.', inputSchema: keyInput, execute: input => interact(input, keyInput, value => executor.pressKey!(value.key, value.ref)) }) } : {}),
    browser_navigate: tool({
      description: 'Navigate the authorized browser tab to a user-requested HTTP or HTTPS URL. HKO means the Hong Kong Observatory, whose official website is https://www.hko.gov.hk/.',
      inputSchema: navigationInput,
      execute: async (input) => {
        try {
          return await run(async () => {
            const parsed = navigationInput.safeParse(input);
            let url: URL;
            try {
              if (!parsed.success) throw new Error('Invalid input');
              url = new URL(parsed.data.url);
              if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) throw new Error('Invalid URL');
            } catch {
              return { ok: false as const, code: 'INVALID_URL', message: 'A valid HTTP or HTTPS URL without credentials is required.', retryable: false };
            }
            return executor.navigate(url.href);
          });
        } catch (error) {
          if (error instanceof ExecutionQueueError) return { ok: false as const, code: error.code, message: error.message, retryable: false };
          return { ok: false as const, code: 'NAVIGATION_FAILED', message: 'Navigation could not be completed.', retryable: false };
        }
      },
    }),
  };
}
