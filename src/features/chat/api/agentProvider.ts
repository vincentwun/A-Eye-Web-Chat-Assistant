import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { defaultApiSettings } from '../../settings/apiRoute.ts';
import { ollamaEndpoint } from '../../settings/ollamaEndpoint.ts';
import { openRouterBaseURL } from './openrouterApi.ts';

type AgentConfig = Partial<typeof defaultApiSettings>;

export function createAgentModel(config: AgentConfig, fetch?: typeof globalThis.fetch) {
  if (config.activeApiMode === 'cloud' && (!config.cloudProvider || config.cloudProvider === 'gemini')) {
    if (config.cloudApiMethod && config.cloudApiMethod !== 'direct') throw new Error('Unsupported Gemini agent endpoint.');
    if (!config.cloudModelName) throw new Error('Gemini model name is required.');
    if (!config.cloudApiKey) throw new Error('Gemini API key is required.');
    return createGoogleGenerativeAI({ apiKey: config.cloudApiKey, fetch })(config.cloudModelName);
  }
  if (config.activeApiMode === 'cloud' && config.cloudProvider === 'openrouter') {
    if (!config.openRouterModelName?.trim()) throw new Error('OpenRouter model ID is required.');
    if (!config.openRouterApiKey) throw new Error('OpenRouter API Key is required.');
    return createOpenAICompatible({ name: 'openrouter', baseURL: openRouterBaseURL, apiKey: config.openRouterApiKey, fetch })(config.openRouterModelName.trim());
  }
  if (config.activeApiMode === 'local' && config.localApiMode === 'ollama') {
    if (!config.localMultimodalModel) throw new Error('Ollama model name is required.');
    return createOpenAICompatible({ name: 'ollama', baseURL: `${ollamaEndpoint(config.ollamaApiUrl)}/v1`, fetch })(config.localMultimodalModel);
  }
  throw new Error('Unsupported agent provider.');
}
