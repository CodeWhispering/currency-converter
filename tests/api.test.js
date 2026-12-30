import { describe, it, expect, vi } from 'vitest';
import { createRatesClient, RatesError, toISODate } from '../src/api.js';

/** Cria um fetch falso que responde com o corpo e status informados. */
function fakeFetch(body, { status = 200, invalidJson = false } = {}) {
  return vi.fn(async () => ({
    ok: status >= 200 && status < 300,
    status,
    json: async () => {
      if (invalidJson) throw new SyntaxError('Unexpected token');
      return body;
    },
  }));
}

describe('getLatestRate', () => {
  it('monta a URL e devolve a cotação', async () => {
    const fetchImpl = fakeFetch({ amount: 1, base: 'USD', date: '2026-11-30', rates: { BRL: 5.3124 } });
    const client = createRatesClient({ baseUrl: 'https://api.test/v1/', fetchImpl });

    const result = await client.getLatestRate('USD', 'BRL');

    expect(result).toEqual({ base: 'USD', target: 'BRL', rate: 5.3124, date: '2026-11-30' });
    expect(fetchImpl).toHaveBeenCalledWith(
      'https://api.test/v1/latest?base=USD&symbols=BRL',
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    );
  });

  it('não consulta a API quando as moedas são iguais', async () => {
    const fetchImpl = fakeFetch({});
    const client = createRatesClient({ fetchImpl });
    const result = await client.getLatestRate('BRL', 'BRL');
    expect(result.rate).toBe(1);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('rejeita códigos de moeda inválidos antes de chamar a API', async () => {
    const fetchImpl = fakeFetch({});
    const client = createRatesClient({ fetchImpl });
    await expect(client.getLatestRate('usd', 'BRL')).rejects.toMatchObject({ kind: 'invalid' });
    await expect(client.getLatestRate('USD', 'BR&x=1')).rejects.toThrow(RatesError);
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('valida o formato da resposta', async () => {
    const client = createRatesClient({ fetchImpl: fakeFetch({ date: '2026-11-30', rates: {} }) });
    await expect(client.getLatestRate('USD', 'BRL')).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('rejeita cotação zero ou negativa', async () => {
    const client = createRatesClient({
      fetchImpl: fakeFetch({ date: '2026-11-30', rates: { BRL: 0 } }),
    });
    await expect(client.getLatestRate('USD', 'BRL')).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('inclui a mensagem da API em erros HTTP', async () => {
    const client = createRatesClient({
      fetchImpl: fakeFetch({ message: 'not found' }, { status: 404 }),
    });
    await expect(client.getLatestRate('USD', 'XYZ')).rejects.toMatchObject({
      kind: 'http',
      status: 404,
      message: expect.stringContaining('not found'),
    });
  });

  it('trata erro HTTP sem corpo JSON', async () => {
    const client = createRatesClient({ fetchImpl: fakeFetch(null, { status: 503, invalidJson: true }) });
    await expect(client.getLatestRate('USD', 'BRL')).rejects.toMatchObject({ kind: 'http', status: 503 });
  });

  it('trata JSON inválido em resposta de sucesso', async () => {
    const client = createRatesClient({ fetchImpl: fakeFetch(null, { invalidJson: true }) });
    await expect(client.getLatestRate('USD', 'BRL')).rejects.toMatchObject({ kind: 'invalid' });
  });

  it('classifica falha de rede', async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const client = createRatesClient({ fetchImpl });
    await expect(client.getLatestRate('USD', 'BRL')).rejects.toMatchObject({ kind: 'network' });
  });

  it('aborta a requisição após o tempo limite', async () => {
    const fetchImpl = vi.fn(
      (_url, { signal }) =>
        new Promise((_resolve, reject) => {
          signal.addEventListener('abort', () => reject(new DOMException('Aborted', 'AbortError')));
        }),
    );
    const client = createRatesClient({ fetchImpl, timeoutMs: 20 });
    await expect(client.getLatestRate('USD', 'BRL')).rejects.toMatchObject({ kind: 'timeout' });
  });
});

describe('getCurrencies', () => {
  it('devolve o mapa de moedas', async () => {
    const body = { BRL: 'Brazilian Real', USD: 'United States Dollar' };
    const client = createRatesClient({ fetchImpl: fakeFetch(body) });
    await expect(client.getCurrencies()).resolves.toEqual(body);
  });

  it('rejeita formatos inesperados', async () => {
    for (const body of [[], {}, { brl: 'x' }, { BRL: 1 }, null]) {
      const client = createRatesClient({ fetchImpl: fakeFetch(body) });
      await expect(client.getCurrencies()).rejects.toMatchObject({ kind: 'invalid' });
    }
  });
});

describe('getSeries', () => {
  it('converte o objeto de datas em pontos ordenados', async () => {
    const fetchImpl = fakeFetch({
      base: 'USD',
      start_date: '2026-11-02',
      end_date: '2026-11-04',
      rates: {
        '2026-11-04': { BRL: 5.4 },
        '2026-11-02': { BRL: 5.2 },
        '2026-11-03': { BRL: 5.3 },
        'lixo': { BRL: 1 },
        '2026-11-05': { EUR: 1 },
      },
    });
    const client = createRatesClient({ baseUrl: 'https://api.test/v1', fetchImpl });

    const series = await client.getSeries('USD', 'BRL', new Date('2026-11-02T12:00:00Z'));

    expect(series).toEqual([
      { date: '2026-11-02', rate: 5.2 },
      { date: '2026-11-03', rate: 5.3 },
      { date: '2026-11-04', rate: 5.4 },
    ]);
    expect(fetchImpl.mock.calls[0][0]).toBe('https://api.test/v1/2026-11-02..?base=USD&symbols=BRL');
  });

  it('rejeita resposta sem taxas', async () => {
    const client = createRatesClient({ fetchImpl: fakeFetch({}) });
    await expect(client.getSeries('USD', 'BRL', new Date())).rejects.toMatchObject({ kind: 'invalid' });
  });
});

describe('toISODate', () => {
  it('formata em UTC', () => {
    expect(toISODate(new Date('2026-01-05T23:30:00Z'))).toBe('2026-01-05');
  });
});
