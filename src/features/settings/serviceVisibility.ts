export function cloudVisibility(service: string) {
  return {
    gateway: service === 'gateway',
    geminiModel: service === 'gateway',
    openRouter: service === 'openrouter',
    cloudflare: service === 'cloudflare',
  };
}

export function localVisibility(service: string) {
  return {
    ollama: service === 'ollama',
    lmstudio: service === 'lmstudio',
  };
}
