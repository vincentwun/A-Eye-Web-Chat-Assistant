import { MistralCore } from '@mistralai/mistralai/core.js';
import { betaConversationsStart } from '@mistralai/mistralai/funcs/betaConversationsStart.js';
import { chatComplete } from '@mistralai/mistralai/funcs/chatComplete.js';
import { unwrap } from '@mistralai/mistralai/types/fp.js';
import { MistralError } from '@mistralai/mistralai/models/errors/index.js';
import type { ChatCompletionRequest } from '@mistralai/mistralai/models/components/index.js';
import type { StandardMessage } from './openaiMessageFormat.ts';

type ChatCompletionRequestMessage = ChatCompletionRequest['messages'][number];

type MistralConfig = { mistralApiKey?: string; mistralModelName?: string };
type OutputChunk = { type: string; text?: string; url?: string; title?: string };
type ConversationOutput = { type: string; content?: string | OutputChunk[] };

function processConversationResponse(outputs: ConversationOutput[]) {
    let finalContent = "";
    const references = new Set();

    if (!outputs || !Array.isArray(outputs)) {
        return "";
    }

    const messageOutput = outputs.find(o => o.type === 'message.output');
    if (!messageOutput || !messageOutput.content) {
        return "";
    }

    const contentBlock = messageOutput.content;

    if (Array.isArray(contentBlock)) {
        contentBlock.forEach(chunk => {
            if (chunk.type === 'text' && chunk.text) {
                finalContent += chunk.text;
            } else if (chunk.type === 'tool_reference' && chunk.url) {
                const title = chunk.title || chunk.url;
                if (!finalContent.includes(chunk.url)) {
                    references.add(`[${title}](${chunk.url})`);
                }
            }
        });
    } else if (typeof contentBlock === 'string') {
        finalContent = contentBlock;
    } else {
        console.warn("Unrecognized Mistral message.output.content format:", contentBlock);
        return "";
    }

    if (references.size > 0) {
        finalContent = finalContent.trim();
        finalContent += "\n\n**Sources:**\n- " + [...references].join('\n- ');
    }

    return finalContent.trim();
}

export async function sendMistralRequest(apiConfig: MistralConfig, standardMessages: StandardMessage[], mimeType = 'image/png') {
    if (!apiConfig.mistralApiKey) throw new Error('Mistral API Key not configured.');
    if (!apiConfig.mistralModelName) throw new Error('Mistral model name not set.');

    const client = new MistralCore({ apiKey: apiConfig.mistralApiKey, retryConfig: { strategy: 'none' } });
    const hasImage = standardMessages.some(m => m.images?.length);
    const apiName = hasImage ? 'Mistral Chat API' : 'Mistral Conversations API';
    try {
        if (hasImage) {
            const messages: ChatCompletionRequestMessage[] = standardMessages.flatMap<ChatCompletionRequestMessage>(message => {
                if (message.role === 'system') return message.content ? [{ role: 'system' as const, content: message.content }] : [];
                const content = [
                    ...(message.content ? [{ type: 'text' as const, text: message.content }] : []),
                    ...(message.images ?? []).map(image => ({ type: 'image_url' as const, imageUrl: `data:${mimeType};base64,${image}` })),
                ];
                if (!content.length) return [];
                return [{ role: message.role === 'assistant' ? 'assistant' as const : 'user' as const, content }];
            });
            if (!messages.length) throw new Error('Cannot send empty request to Mistral chat completions endpoint.');
            const data = unwrap(await chatComplete(client, { model: apiConfig.mistralModelName, messages, maxTokens: 4096 }));
            if (!data.choices?.[0]?.message) throw new Error('Could not parse Mistral chat completions response.');
            return data.choices[0].message.content;
        }

        const inputs = standardMessages
            .filter((m): m is StandardMessage & { content: string } => m.role !== 'system' && !!m.content)
            .map(m => ({ type: 'message.input' as const, role: m.role === 'assistant' ? 'assistant' as const : 'user' as const, content: m.content }));
        if (!inputs.length) throw new Error('Cannot send empty request to Mistral conversations endpoint.');
        const data = unwrap(await betaConversationsStart(client, {
            model: apiConfig.mistralModelName,
            inputs,
            instructions: standardMessages.find(m => m.role === 'system')?.content ||
                'You are a helpful assistant. Use your websearch abilities to find up-to-date information when needed.',
            completionArgs: { maxTokens: 4096 },
            ...(apiConfig.mistralModelName !== 'pixtral-large-latest' ? { tools: [{ type: 'web_search_premium' as const }] } : {}),
        }));
        return processConversationResponse(data.outputs as unknown as ConversationOutput[]);
    } catch (error) {
        if (error instanceof MistralError) {
            let detail = `API Error (${error.statusCode})`;
            try {
                const body = JSON.parse(error.body);
                detail = body?.message || body?.error?.message || detail;
            } catch { /* Keep the HTTP status if the response is not JSON. */ }
            error.message = `${apiName}: ${detail}`;
        }
        throw error;
    }
}
