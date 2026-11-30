export const ollamaModels = {
  Gemma: ['gemma3:4b', 'gemma3:12b', 'gemma3:27b', 'gemma4:e2b', 'gemma4:e4b', 'gemma4:12b', 'gemma4:26b', 'gemma4:31b'],
  Qwen: ['qwen3-vl:8b', 'qwen3-vl:32b', 'qwen3.5:0.8b', 'qwen3.5:2b', 'qwen3.5:4b', 'qwen3.5:9b', 'qwen3.5:27b', 'qwen3.5:35b', 'qwen3.5:122b'],
};
export const lmstudioModels = {
  Google: ['google/gemma-3-4b', 'google/gemma-3-12b', 'google/gemma-3-27b'],
  Qwen: ['qwen/qwen3-vl-8b', 'qwen/qwen3-vl-32b'],
};
export function isCustomModel(groups: Record<string, string[]>, value: string) {
  return !Object.values(groups).some(models => models.includes(value));
}
