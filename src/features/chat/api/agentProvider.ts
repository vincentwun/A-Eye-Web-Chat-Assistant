import { createGoogleGenerativeAI } from '@ai-sdk/google';
import { createMistral } from '@ai-sdk/mistral';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { defaultApiSettings } from '../../settings/apiRoute.ts';

type AgentConfig = Partial<typeof defaultApiSettings>;

export function createAgentModel(config: AgentConfig, fetch?: typeof globalThis.fetch) {
  if (config.activeApiMode === 'cloud' && (!config.cloudProvider || config.cloudProvider === 'gemini')) {
    if (config.cloudApiMethod && config.cloudApiMethod !== 'direct') throw new Error('Unsupported Gemini agent endpoint.');
    if (!config.cloudModelName) throw new Error('Gemini model name is required.');
    if (!config.cloudApiKey) throw new Error('Gemini API key is required.');
    return createGoogleGenerativeAI({ apiKey: config.cloudApiKey, fetch })(config.cloudModelName);
  }
  if (config.activeApiMode === 'cloud' && config.cloudProvider === 'mistral') {
    if (!config.mistralModelName) throw new Error('Mistral model name is required.');
    if (!config.mistralApiKey) throw new Error('Mistral API key is required.');
    return createMistral({ apiKey: config.mistralApiKey, fetch })(config.mistralModelName);
  }
  if (config.activeApiMode === 'local' && config.localApiMode === 'ollama') {
    if (!config.localMultimodalModel) throw new Error('Ollama model name is required.');
    return createOpenAICompatible({ name: 'ollama', baseURL: 'http://localhost:11434/v1', fetch })(config.localMultimodalModel);
  }
  throw new Error('Unsupported agent provider.');
}
