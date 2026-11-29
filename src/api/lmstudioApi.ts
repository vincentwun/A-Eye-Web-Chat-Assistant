import { LMStudioClient, type ChatMessageInput } from '@lmstudio/sdk';
import type { StandardMessage } from './openaiMessageFormat.ts';

export async function sendLmstudioRequest(apiConfig: { lmstudioModelName?: string }, standardMessages: StandardMessage[], mimeType = 'image/png') {
  if (!apiConfig.lmstudioModelName) throw new Error('LM Studio model name is not set.');
  if (!standardMessages.length) throw new Error('Cannot send an empty request to LM Studio.');

  const client = new LMStudioClient({ baseUrl: 'ws://localhost:1234' });
  try {
    const extension = mimeType === 'image/jpeg' ? 'jpg' : mimeType === 'image/webp' ? 'webp' : 'png';
    const messages: ChatMessageInput[] = await Promise.all(standardMessages.map(async msg => ({
      role: msg.role === 'assistant' || msg.role === 'system' ? msg.role : 'user',
      content: msg.content || '',
      images: await Promise.all((msg.images || []).map((image, index) =>
        client.files.prepareImageBase64(`image-${index}.${extension}`, image))),
    })));
    const model = await client.llm.model(apiConfig.lmstudioModelName);
    return (await model.respond(messages)).content;
  } finally {
    await client[Symbol.asyncDispose]();
  }
}
