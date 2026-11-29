import { APICallError, InvalidResponseDataError, generateText, type ModelMessage } from 'ai';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import type { StandardMessage } from './apiService.ts';

export async function sendVllmRequest(
  apiConfig: { localApiUrl?: string; vllmModelName?: string },
  standardMessages: StandardMessage[],
  mimeType = 'image/jpeg',
) {
  if (!apiConfig.localApiUrl) throw new Error('vLLM Server URL is not set.');
  if (!apiConfig.vllmModelName) throw new Error('vLLM model name is not set.');
  if (!standardMessages.length) throw new Error('Cannot send an empty request to vLLM.');

  let baseURL: string;
  try {
    baseURL = new URL('/v1', apiConfig.localApiUrl).toString().replace(/\/$/, '');
  } catch {
    throw new Error(`Invalid vLLM Server URL provided: ${apiConfig.localApiUrl}`);
  }

  const system = standardMessages.filter(message => message.role === 'system').map(message => message.content || '').join('\n');
  const messages: ModelMessage[] = standardMessages.filter(message => message.role !== 'system').map(message => {
    if (message.role === 'assistant') return { role: 'assistant', content: message.content || '' };
    return {
      role: 'user',
      content: [
        ...(message.content ? [{ type: 'text' as const, text: message.content }] : []),
        ...(message.images ?? []).map(image => ({ type: 'file' as const, data: image, mediaType: mimeType })),
      ],
    };
  });
  const provider = createOpenAICompatible({ name: 'vllm', baseURL });
  try {
    const result = await generateText({ model: provider(apiConfig.vllmModelName), system: system || undefined, messages, maxOutputTokens: 4096, maxRetries: 0 });
    return result.text || 'Error: Could not parse vLLM response.';
  } catch (error) {
    if (APICallError.isInstance(error) && error.statusCode && error.statusCode >= 400) {
      throw new Error(`API Error (${error.statusCode}): ${error.message}`);
    }
    if (InvalidResponseDataError.isInstance(error) || (APICallError.isInstance(error) && error.statusCode && error.statusCode < 300)) {
      return 'Error: Could not parse vLLM response.';
    }
    throw error;
  }
}
