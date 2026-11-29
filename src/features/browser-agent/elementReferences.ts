type Scope = { tabId: number; documentId: string; frameId: number };
type Target = { selector: string; text: string };

export function createElementReferences(scope: Scope) {
  const boundScope = { ...scope };
  const entries = new Map<string, Target>();
  return {
    replace(targets: Target[]) {
      entries.clear();
      return targets.map(target => {
        const ref = crypto.randomUUID();
        entries.set(ref, { ...target });
        return ref;
      });
    },
    resolve(ref: string, current: Scope) {
      if (current.tabId !== boundScope.tabId || current.documentId !== boundScope.documentId || current.frameId !== boundScope.frameId) return null;
      const target = entries.get(ref);
      return target ? { ...target } : null;
    },
    clear() { entries.clear(); },
  };
}
