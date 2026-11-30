import { generateText, stepCountIs, tool } from 'ai';
import { z } from 'zod';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
import { createAgentModel } from '../src/features/chat/api/agentProvider.ts';
import { verifyAgentCapability } from '../src/features/chat/api/agentCapability.ts';
import { createBrowserTools } from '../src/features/browser-agent/browserTools.ts';
import { runAgent } from '../src/features/chat/agent.ts';

export async function verifyLiveModel(model, config) {
  const report = { chat: false, singleTool: false, twoStepTools: false, browserTools: false };
  try {
    const result = await generateText({ model, prompt: 'Reply briefly: what is 2 plus 2?', maxRetries: 0, abortSignal: AbortSignal.timeout(60_000) });
    report.chat = /\b(?:4|four)\b/i.test(result.text);
  } catch { /* Report each capability independently. */ }

  try {
    let calls = 0;
    const result = await generateText({
      model, prompt: 'Call probe with value "first", then reply Done.',
      tools: { probe: tool({ inputSchema: z.object({ value: z.literal('first') }).strict(), execute: async () => { calls++; return { value: 'first' }; } }) },
      prepareStep: ({ stepNumber }) => ({ toolChoice: stepNumber === 0 ? 'required' : 'auto' }),
      stopWhen: stepCountIs(2), maxRetries: 0, abortSignal: AbortSignal.timeout(60_000),
    });
    report.singleTool = calls === 1 && result.steps.some(step => step.toolResults.length === 1) && !!result.text.trim();
  } catch { /* The remaining checks may still succeed. */ }

  const storage = { get: async () => ({}), set: async () => {} };
  try { report.twoStepTools = await verifyAgentCapability(config, storage, model); } catch { /* Report failure without exposing provider errors. */ }

  try {
    const fixtureUrl = 'https://example.com/';
    const calls = [];
    const tools = createBrowserTools({
      navigate: async url => { calls.push(url); return { ok: true, data: { url } }; },
      snapshot: async () => { calls.push('snapshot'); return { ok: true, data: { title: 'Fixture Page', elements: [] } }; },
    });
    const result = await runAgent({ model, messages: [{ role: 'user', content: `Open ${fixtureUrl} and inspect the page title.` }], tools, timeoutMs: 90_000 });
    report.browserTools = calls.length === 2 && calls[0] === fixtureUrl && calls[1] === 'snapshot' && !!result.text.trim();
  } catch { /* Browser execution is simulated, not a real browser test. */ }
  return report;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [provider, modelId] = process.argv.slice(2);
  const apiKey = provider === 'gemini' ? process.env.GEMINI_API : provider === 'openrouter' ? process.env.OPENROUTER_API_KEY : '';
  if (!['gemini', 'openrouter'].includes(provider) || !modelId || !apiKey) {
    console.error('Usage: node --env-file=.env scripts/verify-live-agent.mjs <gemini|openrouter> <model-id> (requires the corresponding API key)');
    process.exitCode = 1;
  } else {
    const config = provider === 'gemini'
      ? { activeApiMode: 'cloud', cloudProvider: 'gemini', cloudModelName: modelId, cloudApiKey: apiKey }
      : { activeApiMode: 'cloud', cloudProvider: 'openrouter', openRouterModelName: modelId, openRouterApiKey: apiKey };
    const report = await verifyLiveModel(createAgentModel(config), config);
    const require = createRequire(import.meta.url);
    const sdk = Object.fromEntries(['ai', '@ai-sdk/google', '@ai-sdk/openai-compatible'].map(name => [name, require(`${name}/package.json`).version]));
    console.log(JSON.stringify({ provider, model: modelId, endpoint: provider === 'gemini' ? 'Gemini direct' : 'https://openrouter.ai/api/v1', sdk, ...report, browser: 'simulated', vision: 'not tested', streaming: 'not tested' }));
    if (Object.values(report).some(value => !value)) process.exitCode = 1;
  }
}
