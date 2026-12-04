import { sendCompatibleRequest } from './openrouterApi.ts';

type CloudflareConfig = { cloudflareAccountId?: string; cloudflareAuthToken?: string; cloudflareModelName?: string };
type Message = { role: string; content: string; images?: string[] | null };

export async function sendCloudflareRequest(config: CloudflareConfig, messages: Message[], mimeType = 'image/png', fetchImpl: typeof globalThis.fetch = globalThis.fetch) {
  if (!config.cloudflareAccountId?.trim()) throw new Error('Cloudflare Account ID is required.');
  if (!config.cloudflareAuthToken) throw new Error('Cloudflare Auth Token is required.');
  if (!config.cloudflareModelName?.trim()) throw new Error('Cloudflare model ID is required.');
  const baseURL = `https://api.cloudflare.com/client/v4/accounts/${encodeURIComponent(config.cloudflareAccountId.trim())}/ai/v1`;
  return sendCompatibleRequest(baseURL, config.cloudflareAuthToken, config.cloudflareModelName.trim(), messages, mimeType, fetchImpl);
}
