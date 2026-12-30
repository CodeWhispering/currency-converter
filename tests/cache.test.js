import { describe, it, expect } from 'vitest';
import { createCache } from '../src/cache.js';

function memoryStorage() {
  const data = {};
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = String(value);
    },
  };
}

describe('createCache', () => {
  it('devolve null quando não há entrada', () => {
    expect(createCache({ storage: memoryStorage() }).get('x', 1000)).toBeNull();
  });

  it('marca como fresca dentro do prazo e vencida depois dele', () => {
    let time = 1000;
    const cache = createCache({ storage: memoryStorage(), now: () => time });
    cache.set('rate', { rate: 5 });

    time = 1500;
    expect(cache.get('rate', 1000)).toEqual({ value: { rate: 5 }, savedAt: 1000, fresh: true });

    time = 3000;
    expect(cache.get('rate', 1000)).toMatchObject({ value: { rate: 5 }, fresh: false });
  });

  it('usa o prefixo nas chaves', () => {
    const storage = memoryStorage();
    createCache({ storage, prefix: 'app:' }).set('k', 1);
    expect(Object.keys(storage.data)).toEqual(['app:k']);
  });

  it('ignora dados corrompidos', () => {
    const storage = memoryStorage();
    storage.setItem('p:a', '{quebrado');
    storage.setItem('p:b', JSON.stringify({ value: 1 }));
    const cache = createCache({ storage, prefix: 'p:' });
    expect(cache.get('a', 1000)).toBeNull();
    expect(cache.get('b', 1000)).toBeNull();
  });

  it('não quebra quando o storage falha', () => {
    const storage = {
      getItem: () => {
        throw new Error('bloqueado');
      },
      setItem: () => {
        throw new Error('cota');
      },
    };
    const cache = createCache({ storage });
    expect(cache.set('k', 1)).toBe(false);
    expect(cache.get('k', 1000)).toBeNull();
  });
});
