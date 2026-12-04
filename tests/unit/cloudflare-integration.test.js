import { test } from 'node:test';
import assert from 'node:assert/strict';
import { generateText } from 'ai';
import { createAgentModel } from '../../src/features/chat/api/agentProvider.ts';
import { agentCapabilityKey } from '../../src/features/chat/api/agentCapability.ts';
import { defaultApiSettings } from '../../src/features/settings/apiRoute.ts';


const config = { activeApiMode: 'cloud', cloudProvider: 'cloudflare', cloudflareAccountId: 'account', cloudflareAuthToken: 'secret', cloudflareModelName: '@cf/google/gemma-4-26b-a4b-it' };
const response = () => Response.json({ id: 'id', object: 'chat.completion', created: 1, model: config.cloudflareModelName, choices: [{ index: 0, message: { role: 'assistant', content: 'ok' }, finish_reason: 'stop' }], usage: { prompt_tokens: 1, completion_tokens: 1, total_tokens: 2 } });

test('Cloudflare agent sends requests to the account endpoint and has a capability key', async () => {
 let destination; const model = createAgentModel(config, async url => { destination = String(url); return response(); });
 assert.equal((await generateText({ model, prompt: 'hello' })).text, 'ok');
 assert.equal(destination, 'https://api.cloudflare.com/client/v4/accounts/account/ai/v1/chat/completions');
 assert.ok(agentCapabilityKey(config));
});

test('Cloudflare chat sends image input to the configured model', async () => {
 const { sendCloudflareRequest } = await import('../../src/features/chat/api/cloudflareApi.ts').catch(() => ({}));
 assert.equal(typeof sendCloudflareRequest, 'function');
 let request; const text = await sendCloudflareRequest(config, [{ role: 'user', content: 'describe', images: ['abc'] }], 'image/png', async (url, init) => { request = { url: String(url), body: JSON.parse(init.body), headers: init.headers }; return response(); });
 assert.equal(text, 'ok'); assert.equal(request.body.model, config.cloudflareModelName); assert.equal(request.body.messages[0].content[1].image_url.url, 'data:image/png;base64,abc');
 assert.equal(request.headers.Authorization, 'Bearer secret');
});

test('new installations use requested provider and models', () => {
 assert.equal(defaultApiSettings.cloudProvider, 'openrouter');
 assert.equal(defaultApiSettings.openRouterModelName, 'nvidia/nemotron-3.5-super-vl:free');
 assert.equal(defaultApiSettings.cloudflareModelName, '@cf/google/gemma-4-26b-a4b-it');
});
