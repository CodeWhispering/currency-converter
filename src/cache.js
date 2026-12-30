/**
 * Cache com prazo de validade sobre o localStorage.
 *
 * Diferente de um cache comum, entradas vencidas não são descartadas:
 * `get` as devolve com `fresh: false`, para que a interface possa exibir
 * a última cotação conhecida (devidamente sinalizada) quando a API falhar.
 */
export function createCache({
  storage = globalThis.localStorage,
  prefix = 'currency-converter:',
  now = () => Date.now(),
} = {}) {
  return {
    get(key, ttlMs) {
      try {
        const raw = storage?.getItem(prefix + key);
        if (!raw) return null;
        const entry = JSON.parse(raw);
        if (!entry || typeof entry.savedAt !== 'number' || !('value' in entry)) return null;
        return { value: entry.value, savedAt: entry.savedAt, fresh: now() - entry.savedAt < ttlMs };
      } catch {
        return null;
      }
    },

    set(key, value) {
      try {
        storage?.setItem(prefix + key, JSON.stringify({ value, savedAt: now() }));
        return true;
      } catch {
        return false;
      }
    },
  };
}
