import type { LanguageModel, ModelMessage } from 'ai';
import { createBrowserTools } from '../browser-agent/browserTools.ts';
import { runAgent } from './agent.ts';

type Executor = Parameters<typeof createBrowserTools>[0] & { close(): Promise<void> };

export function createAgentSession(options: {
  model: LanguageModel;
  createExecutor: (signal: AbortSignal, userText: string) => Promise<Executor>;
  responseLanguage?: string;
  behaviorInstructions?: string;
  timeoutMs?: number;
}) {
  let turns: ModelMessage[][] = [];
  let active: AbortController | undefined;
  let activeDone: Promise<void> | undefined;
  return {
    async send(text: string) {
      if (active?.signal.aborted) await activeDone;
      if (active) throw new Error('Another agent request is already in progress.');
      const controller = new AbortController();
      active = controller;
      let finish: () => void = () => {};
      activeDone = new Promise(resolve => { finish = resolve; });
      const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 120_000);
      let executor: Executor | undefined;
      try {
        executor = await options.createExecutor(controller.signal, text);
        if (controller.signal.aborted) throw new DOMException('Task cancelled.', 'AbortError');
        const user: ModelMessage = { role: 'user', content: text };
        const result = await runAgent({ model: options.model, messages: [...turns.flat(), user], tools: createBrowserTools(executor, { signal: controller.signal }), signal: controller.signal, responseLanguage: options.responseLanguage, behaviorInstructions: options.behaviorInstructions, timeoutMs: options.timeoutMs });
        if (controller.signal.aborted) throw new DOMException('Task cancelled.', 'AbortError');
        const answer = result.text.trim() || 'The task is incomplete. I could not verify its outcome.';
        const messages = result.steps.flatMap(step => step.response.messages);
        if (!result.text.trim()) messages.push({ role: 'assistant', content: answer });
        turns = [...turns, [user, ...messages]].slice(-10);
        return answer;
      } finally {
        clearTimeout(timer);
        try { if (executor) await executor.close(); }
        finally {
          if (active === controller) active = undefined;
          finish();
        }
      }
    },
    cancel() { active?.abort(); },
    appendExternalTurn(user: string, assistant: string) {
      if (active) throw new Error('Another agent request is already in progress.');
      turns = [...turns, [{ role: 'user' as const, content: user }, { role: 'assistant' as const, content: assistant }]].slice(-10);
    },
    clear() { active?.abort(); turns = []; },
  };
}
