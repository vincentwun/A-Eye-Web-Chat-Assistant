export const ollamaModels = {
  Gemma: ['gemma4:e2b', 'gemma4:e4b', 'gemma4:12b', 'gemma4:26b', 'gemma4:31bq'],
  Qwen: ['qwen3.5:2b', 'qwen3.5:4b', 'qwen3.5:9b', 'qwen3.5:27b', 'qwen3.5:35b'],
};
export const lmstudioModels = {
  Gemma: ['google/gemma-4-e2b-qat', 'google/gemma-4-e4b-qat', 'google/gemma-4-12b-qat', 'google/gemma-4-26b-a4b-qat', 'google/gemma-4-31b-qat'],
  Qwen: ['qwen/qwen3.5-2b', 'qwen/qwen3.5-4b', 'qwen/qwen3.5-9b', 'qwen/qwen3.5-27b', 'qwen/qwen3.5-35b-a3b'],
};
export const openRouterModels = {
  NVIDIA: ['nvidia/nemotron-3.5-super-vl:free', 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free'],
};
export const cloudflareModels = { Google: ['@cf/google/gemma-4-26b-a4b-it'] };
export function isCustomModel(groups: Record<string, string[]>, value: string) {
  return !Object.values(groups).some(models => models.includes(value));
}
