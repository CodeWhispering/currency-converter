/**
 * Cliente da API Frankfurter (taxas de referência do Banco Central Europeu).
 * Documentação: https://frankfurter.dev — não exige chave de API.
 *
 * O `fetch` é injetável para que os testes rodem sem rede.
 */

export const DEFAULT_BASE_URL = 'https://api.frankfurter.dev/v1';

export class RatesError extends Error {
  /**
   * @param {string} message Mensagem amigável para o usuário
   * @param {'network'|'timeout'|'http'|'invalid'} kind Categoria do erro
   * @param {{ status?: number, cause?: unknown }} [details]
   */
  constructor(message, kind, details = {}) {
    super(message, { cause: details.cause });
    this.name = 'RatesError';
    this.kind = kind;
    this.status = details.status;
  }
}

const CURRENCY_CODE = /^[A-Z]{3}$/;

export function assertCurrency(code) {
  if (typeof code !== 'string' || !CURRENCY_CODE.test(code)) {
    throw new RatesError(`Código de moeda inválido: ${code}`, 'invalid');
  }
}

/** Data no formato AAAA-MM-DD (UTC). */
export function toISODate(date) {
  return date.toISOString().slice(0, 10);
}

export function createRatesClient({
  baseUrl = DEFAULT_BASE_URL,
  fetchImpl = (...args) => globalThis.fetch(...args),
  timeoutMs = 8000,
} = {}) {
  const root = baseUrl.replace(/\/+$/, '');

  async function request(path) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    let response;
    try {
      response = await fetchImpl(`${root}${path}`, {
        signal: controller.signal,
        headers: { Accept: 'application/json' },
      });
    } catch (error) {
      if (controller.signal.aborted) {
        throw new RatesError('O serviço de cotações demorou demais para responder.', 'timeout', {
          cause: error,
        });
      }
      throw new RatesError('Sem conexão com o serviço de cotações.', 'network', { cause: error });
    } finally {
      clearTimeout(timer);
    }

    let body = null;
    try {
      body = await response.json();
    } catch (error) {
      if (response.ok) {
        throw new RatesError('Resposta inesperada do serviço de cotações.', 'invalid', { cause: error });
      }
    }

    if (!response.ok) {
      const detail = body && typeof body.message === 'string' ? ` (${body.message})` : '';
      throw new RatesError(
        `O serviço de cotações respondeu com erro ${response.status}${detail}.`,
        'http',
        { status: response.status },
      );
    }

    return body;
  }

  return {
    /** @returns {Promise<Record<string, string>>} código → nome da moeda */
    async getCurrencies() {
      const body = await request('/currencies');
      const valid =
        body &&
        typeof body === 'object' &&
        !Array.isArray(body) &&
        Object.entries(body).length > 0 &&
        Object.entries(body).every(([code, name]) => CURRENCY_CODE.test(code) && typeof name === 'string');
      if (!valid) throw new RatesError('Lista de moedas em formato inesperado.', 'invalid');
      return body;
    },

    /** @returns {Promise<{ base: string, target: string, rate: number, date: string }>} */
    async getLatestRate(base, target) {
      assertCurrency(base);
      assertCurrency(target);
      if (base === target) {
        return { base, target, rate: 1, date: toISODate(new Date()) };
      }
      const body = await request(`/latest?base=${base}&symbols=${target}`);
      const rate = body?.rates?.[target];
      if (typeof rate !== 'number' || !Number.isFinite(rate) || rate <= 0 || typeof body.date !== 'string') {
        throw new RatesError('Cotação em formato inesperado.', 'invalid');
      }
      return { base, target, rate, date: body.date };
    },

    /** Série diária desde `startDate` até hoje, ordenada por data. */
    async getSeries(base, target, startDate) {
      assertCurrency(base);
      assertCurrency(target);
      if (base === target) return [];
      const body = await request(`/${toISODate(startDate)}..?base=${base}&symbols=${target}`);
      if (!body?.rates || typeof body.rates !== 'object') {
        throw new RatesError('Série histórica em formato inesperado.', 'invalid');
      }
      return Object.entries(body.rates)
        .map(([date, rates]) => ({ date, rate: rates?.[target] }))
        .filter((point) => /^\d{4}-\d{2}-\d{2}$/.test(point.date) && Number.isFinite(point.rate))
        .sort((a, b) => a.date.localeCompare(b.date));
    },
  };
}
