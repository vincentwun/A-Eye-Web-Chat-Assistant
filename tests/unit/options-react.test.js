import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseHTML } from 'linkedom';
import { build } from 'vite';
import { writeFile, unlink } from 'node:fs/promises';

test('React options loads and saves existing settings, including custom models', async () => {
  const { window } = parseHTML('<html><body><div id="options-root"></div></body></html>');
  const originals = new Map();
  const expose = (name, value) => { originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name)); Object.defineProperty(globalThis, name, { value, configurable: true, writable: true }); };
  const stored = {
    apiSettings: { activeApiMode: 'local', localApiMode: 'vllm', localApiUrl: 'http://localhost:8000', vllmModelName: 'saved-model', localMultimodalModel: 'custom-model', cloudProvider: 'gemini', cloudApiMethod: 'direct', cloudApiKey: 'secret', cloudModelName: 'existing-model-id', openRouterApiKey: 'openrouter-secret', openRouterModelName: 'qwen/qwen3.5-9b', uiScale: 120 },
    userPrompts: { responseLanguage: 'en-US', custom: 'keep' },
    'aeye-voice-settings': { sttLanguage: 'en-US', ttsVoiceName: 'English', ttsLanguage: 'en-US' },
  };
  const synth = new window.EventTarget();
  synth.getVoices = () => [{ name: 'English', lang: 'en-US', default: true }];
  window.speechSynthesis = synth;
  window.location = { protocol: 'chrome-extension:' };
  for (const name of ['window', 'document', 'HTMLElement', 'HTMLInputElement', 'HTMLSelectElement', 'Node', 'Event', 'EventTarget']) expose(name, name === 'window' ? window : window[name]);
  expose('navigator', window.navigator);
  expose('chrome', { runtime: {}, storage: { local: {
    async get() { return structuredClone(stored); },
    async set(values) { Object.assign(stored, structuredClone(values)); },
  } } });
  const output = await build({ configFile: false, logLevel: 'silent', build: { ssr: 'src/features/settings/optionsApp.tsx', write: false } });
  const bundle = new URL(`./.options-react-${process.pid}.mjs`, import.meta.url);
  await writeFile(bundle, output.output[0].code);
  let mounted;
  try {
    mounted = await import(bundle.href);
    for (let attempt = 0; attempt < 100 && !document.getElementById('openrouter-api-key-input'); attempt++) {
      await new Promise(resolve => setTimeout(resolve, 20));
    }
    const root = document.getElementById('options-root');
    assert.equal(document.getElementById('cloud-api-key-input'), null);
    assert.equal(document.getElementById('cloud-select-gemini'), null);
    assert.ok(document.getElementById('cloud-select-openrouter'));
    const openRouterKey = document.getElementById('openrouter-api-key-input');
    const openRouterModel = document.getElementById('openrouter-model-name-select');
    assert.equal(openRouterKey.value, 'openrouter-secret');
    assert.equal(openRouterModel.value, 'custom');
    assert.equal(document.getElementById('custom-openrouter-model-input').value, 'qwen/qwen3.5-9b');
    assert.deepEqual([...openRouterModel.options].map(option => option.value), [
      'nvidia/nemotron-3.5-super-vl:free', 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free', 'custom',
    ]);
    const openRouterChoice = document.getElementById('cloud-select-openrouter');
    openRouterChoice.checked = true;
    openRouterChoice.dispatchEvent(new window.Event('click', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.doesNotMatch(document.getElementById('openrouter-api-key-container').className, /hidden/);
    assert.doesNotMatch(document.getElementById('openrouter-model-container').className, /hidden/);
    assert.equal(stored.apiSettings.cloudProvider, 'openrouter');
    assert.equal(stored.apiSettings.openRouterApiKey, 'openrouter-secret');
    assert.equal(stored.apiSettings.openRouterModelName, 'qwen/qwen3.5-9b');
    for (const option of openRouterModel.options) option.selected = false;
    [...openRouterModel.options].find(option => option.value === 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free').selected = true;
    openRouterModel.dispatchEvent(new window.Event('change', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(stored.apiSettings.openRouterModelName, 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free');
    assert.match(document.getElementById('custom-openrouter-model-container').className, /hidden/);
    for (const option of openRouterModel.options) option.selected = false;
    [...openRouterModel.options].find(option => option.value === 'custom').selected = true;
    openRouterModel.dispatchEvent(new window.Event('change', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.doesNotMatch(document.getElementById('custom-openrouter-model-container').className, /hidden/);
    const customOpenRouter = document.getElementById('custom-openrouter-model-input');
    customOpenRouter.value = 'provider/custom-model';
    customOpenRouter.dispatchEvent(new window.Event('focusout', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(stored.apiSettings.openRouterModelName, 'provider/custom-model');
    const cloudflare = document.getElementById('cloud-select-cloudflare');
    cloudflare.checked = true; cloudflare.dispatchEvent(new window.Event('click', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(stored.apiSettings.cloudProvider, 'cloudflare');
    assert.equal(document.getElementById('cloudflare-model-name-select').value, '@cf/google/gemma-4-26b-a4b-it');
    openRouterChoice.checked = true; openRouterChoice.dispatchEvent(new window.Event('click', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
    const geminiModel = document.getElementById('cloud-model-name-input');
    assert.equal(geminiModel.value, 'existing-model-id');
    assert.deepEqual([...geminiModel.options].map(option => option.value), ['existing-model-id', 'gemini-2.5-flash']);
    assert.equal(document.getElementById('custom-ollama-model-input').value, 'custom-model');
    const ollamaOptions = [...document.getElementById('ollama-model-name-select').options].map(option => option.value);
    for (const model of ['gemma4:e2b', 'gemma4:e4b', 'gemma4:12b', 'gemma4:26b', 'gemma4:31bq', 'qwen3.5:2b', 'qwen3.5:4b', 'qwen3.5:9b', 'qwen3.5:27b', 'qwen3.5:35b']) {
      assert.ok(ollamaOptions.includes(model), `${model} must be selectable`);
    }
    assert.equal(document.getElementById('ollama-url-input'), null);
    assert.equal(document.querySelector('label[for="ollama-model-name-select"]').textContent, 'Model Name');
    assert.equal(document.querySelector('label[for="lmstudio-model-name-select"]').textContent, 'Model Name');
    assert.ok([...document.getElementById('lmstudio-model-name-select').options].some(option => option.value === 'qwen/qwen3.5-9b'));
    assert.equal(document.getElementById('ui-scale-value').textContent, '120%');
    const testModel = document.getElementById('test-agent-capability');
    assert.ok(testModel);
    testModel.dispatchEvent(new window.Event('click', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.match(document.getElementById('notification-bar').textContent, /not supported/i);
    assert.match(root.textContent, /previously selected local service is no longer supported/i);
    assert.equal(document.getElementById('local-select-vllm'), null);
    document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(stored.apiSettings.cloudProvider, 'openrouter');
    assert.equal(stored.apiSettings.cloudModelName, 'existing-model-id');
    assert.equal(stored.apiSettings.localApiMode, 'vllm');
    assert.equal(stored.apiSettings.localApiUrl, 'http://localhost:8000');
    assert.equal(stored.apiSettings.vllmModelName, 'saved-model');
    assert.equal(stored.apiSettings.localMultimodalModel, 'custom-model');
    assert.equal(stored.userPrompts.custom, 'keep');
    [...geminiModel.options].find(option => option.value === 'gemini-2.5-flash').selected = true;
    document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(stored.apiSettings.cloudModelName, 'gemini-2.5-flash');
    const ollamaSelect = document.getElementById('ollama-model-name-select');
    [...ollamaSelect.options].find(option => option.value === 'qwen3.5:9b').selected = true;
    ollamaSelect.dispatchEvent(new window.Event('change', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
    document.querySelector('form').dispatchEvent(new window.Event('submit', { bubbles: true, cancelable: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(stored.apiSettings.localMultimodalModel, 'qwen3.5:9b');
    const lmstudio = document.getElementById('local-select-lmstudio');
    lmstudio.checked = true;
    lmstudio.dispatchEvent(new window.Event('click', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.doesNotMatch(document.getElementById('lmstudio-model-container').className, /hidden/);
    assert.match(document.getElementById('ollama-model-container').className, /hidden/);
    const lmSelect = document.getElementById('lmstudio-model-name-select');
    for (const option of lmSelect.options) option.selected = false;
    [...lmSelect.options].find(option => option.value === 'qwen/qwen3.5-9b').selected = true;
    lmSelect.dispatchEvent(new window.Event('change', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(stored.apiSettings.lmstudioModelName, 'qwen/qwen3.5-9b');
    const ollama = document.getElementById('local-select-ollama');
    ollama.checked = true;
    ollama.dispatchEvent(new window.Event('click', { bubbles: true }));
    await new Promise(resolve => setTimeout(resolve, 20));
    assert.equal(ollamaSelect.value, 'qwen3.5:9b');
    assert.equal(stored.apiSettings.lmstudioModelName, 'qwen/qwen3.5-9b');
  } finally {
    mounted?.mountedOptions?.unmount();
    await unlink(bundle);
    for (const [name, descriptor] of originals) descriptor ? Object.defineProperty(globalThis, name, descriptor) : delete globalThis[name];
  }
});
