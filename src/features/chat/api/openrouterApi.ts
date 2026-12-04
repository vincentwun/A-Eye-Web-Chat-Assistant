type OpenRouterConfig = { openRouterApiKey?: string; openRouterModelName?: string };
type Message = { role: string; content: string; images?: string[] | null };
export const openRouterBaseURL = 'https://openrouter.ai/api/v1';

export async function sendOpenRouterRequest(
  config: OpenRouterConfig,
  messages: Message[],
  mimeType = 'image/png',
  fetchImpl: typeof globalThis.fetch = globalThis.fetch,
) {
  if (!config.openRouterApiKey) throw new Error('OpenRouter API Key is required.');
  if (!config.openRouterModelName?.trim()) throw new Error('OpenRouter model ID is required.');

  return sendCompatibleRequest(openRouterBaseURL, config.openRouterApiKey, config.openRouterModelName.trim(), messages, mimeType, fetchImpl);
}

export async function sendCompatibleRequest(baseURL: string, apiKey: string, model: string, messages: Message[], mimeType: string, fetchImpl: typeof globalThis.fetch) {
  const response = await fetchImpl(`${baseURL}/chat/completions`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
    body: JSON.stringify({
      model,
      messages: messages.map(({ role, content, images }) => ({
        role,
        content: images?.length
          ? [{ type: 'text', text: content }, ...images.map(image => ({ type: 'image_url', image_url: { url: `data:${mimeType};base64,${image}` } }))]
          : content,
      })),
    }),
  });
  if (!response.ok) throw new Error(`API request failed (${response.status}).`);
  const data = await response.json() as { choices?: Array<{ message?: { content?: unknown } }> };
  const content = data.choices?.[0]?.message?.content;
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.flatMap(part => part && typeof part === 'object' && typeof (part as { text?: unknown }).text === 'string' ? [(part as { text: string }).text] : []).join('');
  throw new Error('API returned no assistant text.');
}
