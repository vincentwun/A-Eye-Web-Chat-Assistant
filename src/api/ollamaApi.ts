import { Ollama } from 'ollama/browser';
import type { StandardMessage } from './openaiMessageFormat.ts';

export async function sendOllamaRequest(
  apiConfig: { localMultimodalModel?: string },
  standardMessages: StandardMessage[]
) {
  if (!apiConfig.localMultimodalModel) throw new Error('Ollama model name is not set.');

  const client = new Ollama({ host: 'http://localhost:11434' });
  const data: { message?: { content?: unknown }; error?: string; response?: string } = await client.chat({
    model: apiConfig.localMultimodalModel,
    messages: standardMessages.map(msg => ({
      role: msg.role,
      content: msg.content || '',
      ...(msg.images?.length ? { images: msg.images } : {}),
    })),
    stream: false,
  });

  if (typeof data.message?.content === 'string') return data.message.content;
  if (data.error) return `Ollama API Error: ${data.error}`;
  if (typeof data.response === 'string') return data.response;
  return 'Error: Could not parse Ollama response.';
}
