export function cloudVisibility(service: string) {
  return {
    gateway: service === 'gateway',
    geminiKey: service === 'gemini',
    geminiModel: service === 'gemini' || service === 'gateway',
    openRouter: service === 'openrouter',
  };
}

export function localVisibility(service: string) {
  return {
    ollama: service === 'ollama',
    lmstudio: service === 'lmstudio',
  };
}
