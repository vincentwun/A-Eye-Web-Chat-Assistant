export function ollamaEndpoint(value?: string) {
  const url = new URL(value?.trim() || 'http://localhost:11434');
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw new Error('Invalid Ollama server URL.');
  return url.href.replace(/\/+$/, '').replace(/\/v1$/, '');
}
