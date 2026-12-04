import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { defaultApiSettings } from '../../settings/apiRoute.ts';
import { ollamaEndpoint } from '../../settings/ollamaEndpoint.ts';
import { openRouterBaseURL } from './openrouterApi.ts';

type AgentConfig = Partial<typeof defaultApiSettings>;

export function createAgentModel(config: AgentConfig, fetch?: typeof globalThis.fetch) {
  if (config.activeApiMode === 'cloud' && config.cloudProvider === 'openrouter') {
    if (!config.openRouterModelName?.trim()) throw new Error('OpenRouter model ID is required.');
    if (!config.openRouterApiKey) throw new Error('OpenRouter API Key is required.');
    return createOpenAICompatible({ name: 'openrouter', baseURL: openRouterBaseURL, apiKey: config.openRouterApiKey, fetch })(config.openRouterModelName.trim());
  }
  if (config.activeApiMode === 'cloud' && config.cloudProvider === 'cloudflare') {
    if (!config.cloudflareAccountId?.trim()) throw new Error('Cloudflare Account ID is required.');
    if (!config.cloudflareAuthToken) throw new Error('Cloudflare Auth Token is required.');
    if (!config.cloudflareModelName?.trim()) throw new Error('Cloudflare model ID is required.');
    return createOpenAICompatible({ name: 'cloudflare', baseURL: `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(config.cloudflareAccountId.trim())}/ai/v1`, apiKey: config.cloudflareAuthToken, fetch })(config.cloudflareModelName.trim());
  }
  if (config.activeApiMode === 'local' && config.localApiMode === 'ollama') {
    if (!config.localMultimodalModel) throw new Error('Ollama model name is required.');
    return createOpenAICompatible({ name: 'ollama', baseURL: `${ollamaEndpoint()}/v1`, fetch })(config.localMultimodalModel);
  }
  throw new Error('Unsupported agent provider.');
}
