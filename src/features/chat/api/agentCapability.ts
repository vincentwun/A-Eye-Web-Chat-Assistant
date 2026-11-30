import type { defaultApiSettings } from '../../settings/apiRoute.ts';
import { generateText, stepCountIs, tool } from 'ai';
import type { LanguageModel } from 'ai';
import { z } from 'zod';
import { ollamaEndpoint } from '../../settings/ollamaEndpoint.ts';
import { openRouterBaseURL } from './openrouterApi.ts';

type AgentConfig = Partial<typeof defaultApiSettings>;
export const agentCapabilitiesStorageKey = 'agentToolCallingCapabilities';

export function agentCapabilityKey(config: AgentConfig): string | null {
  if (config.activeApiMode === 'local' && config.localApiMode === 'ollama' && config.localMultimodalModel?.trim()) {
    try { return JSON.stringify(['ollama', `${ollamaEndpoint(config.ollamaApiUrl)}/v1`, config.localMultimodalModel.trim()]); }
    catch { return null; }
  }
  if (config.activeApiMode === 'cloud' && (!config.cloudProvider || config.cloudProvider === 'gemini') && (!config.cloudApiMethod || config.cloudApiMethod === 'direct') && config.cloudModelName?.trim()) {
    return JSON.stringify(['gemini', 'direct', config.cloudModelName.trim()]);
  }
  if (config.activeApiMode === 'cloud' && config.cloudProvider === 'openrouter' && config.openRouterModelName?.trim()) {
    return JSON.stringify(['openrouter', openRouterBaseURL, config.openRouterModelName.trim()]);
  }
  return null;
}

export function isAgentCapabilityVerified(config: AgentConfig, capabilities: unknown): boolean {
  const key = agentCapabilityKey(config);
  return !!key && !!capabilities && typeof capabilities === 'object' && Object.hasOwn(capabilities, key) && (capabilities as Record<string, unknown>)[key] === true;
}

export async function verifyAgentCapability(config: AgentConfig, storage: Pick<typeof chrome.storage.local, 'get' | 'set'>, model: LanguageModel) {
  const key = agentCapabilityKey(config);
  if (!key) throw new Error('This provider cannot be tested for browser tools.');
  const calls: string[] = [];
  let passed = false;
  try {
    const result = await generateText({
      model,
      prompt: 'Call capability_probe with value "first". After its result, call capability_probe with value "second". After that result, reply Done.',
      tools: { capability_probe: tool({ inputSchema: z.object({ value: z.enum(['first', 'second']) }).strict(), execute: async ({ value }) => { calls.push(value); return { value }; } }) },
      toolChoice: 'auto',
      stopWhen: stepCountIs(4),
      maxRetries: 0,
      abortSignal: AbortSignal.timeout(60_000),
    });
    passed = calls.length === 2 && calls[0] === 'first' && calls[1] === 'second'
      && result.steps.length >= 3 && result.steps[0].toolResults.length === 1 && result.steps[1].toolResults.length === 1 && !!result.text.trim();
  } catch { passed = false; }
  const stored = await storage.get(agentCapabilitiesStorageKey);
  const current = stored[agentCapabilitiesStorageKey];
  const capabilities = current && typeof current === 'object' && !Array.isArray(current) ? { ...current as Record<string, unknown> } : {};
  capabilities[key] = passed;
  await storage.set({ [agentCapabilitiesStorageKey]: capabilities });
  return passed;
}
