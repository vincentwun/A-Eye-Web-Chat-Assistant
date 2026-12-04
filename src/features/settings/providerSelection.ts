/** Translate the options page's service choices to the existing storage schema. */
export function cloudSelectionFromSettings(provider: string, method: string): string {
  if (provider !== 'gemini') return provider;
  return method === 'proxy' ? 'gateway' : 'openrouter';
}

export function cloudSettingsFromSelection(selection: string | null): { cloudProvider: string; cloudApiMethod?: string } {
  if (selection === 'gateway') return { cloudProvider: 'gemini', cloudApiMethod: 'proxy' };
  return { cloudProvider: selection || 'openrouter' };
}
