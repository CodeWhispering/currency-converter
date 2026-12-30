/**
 * Funções puras de valores monetários: leitura do que o usuário digita,
 * conversão, formatação e estatísticas da série histórica.
 */

export const MAX_AMOUNT = 1e12;

export class AmountError extends Error {
  constructor(message) {
    super(message);
    this.name = 'AmountError';
  }
}

/**
 * Lê um valor digitado em formato brasileiro ou internacional.
 *   "1.234,56" → 1234.56   "1234.56" → 1234.56   "1,5" → 1.5
 *   "1.500"    → 1500  (ponto seguido de grupos de 3 dígitos = milhar)
 */
export function parseAmount(text) {
  if (typeof text !== 'string') throw new AmountError('Informe um valor');
  const clean = text.replace(/\s|R\$|\$|€|£/g, '');
  if (clean === '') throw new AmountError('Informe um valor');
  if (clean.startsWith('-')) throw new AmountError('O valor não pode ser negativo');
  if (!/^[0-9.,]+$/.test(clean)) throw new AmountError('Use apenas números, vírgula e ponto');

  const lastComma = clean.lastIndexOf(',');
  const lastDot = clean.lastIndexOf('.');
  let normalized;

  if (lastComma !== -1 && lastDot !== -1) {
    // O separador que aparece por último é o decimal.
    const decimal = lastComma > lastDot ? ',' : '.';
    const thousands = decimal === ',' ? '.' : ',';
    normalized = clean.split(thousands).join('').replace(decimal, '.');
  } else if (lastComma !== -1) {
    if ((clean.match(/,/g) || []).length > 1) {
      if (!/^\d{1,3}(,\d{3})+$/.test(clean)) throw new AmountError('Valor em formato inválido');
      normalized = clean.replace(/,/g, '');
    } else {
      normalized = clean.replace(',', '.');
    }
  } else if (lastDot !== -1) {
    normalized = /^\d{1,3}(\.\d{3})+$/.test(clean) ? clean.replace(/\./g, '') : clean;
  } else {
    normalized = clean;
  }

  if (!/^\d*\.?\d+$|^\d+\.$/.test(normalized)) throw new AmountError('Valor em formato inválido');
  const value = Number(normalized);
  if (!Number.isFinite(value)) throw new AmountError('Valor em formato inválido');
  if (value > MAX_AMOUNT) throw new AmountError('Valor acima do limite suportado');
  return value;
}

/** Converte com arredondamento para evitar ruído de ponto flutuante. */
export function convert(amount, rate) {
  if (!Number.isFinite(amount) || amount < 0) throw new RangeError('Valor inválido');
  if (!Number.isFinite(rate) || rate <= 0) throw new RangeError('Cotação inválida');
  return Number((amount * rate).toPrecision(15));
}

/** Formata como moeda; usa o código ISO quando o símbolo não for conhecido. */
export function formatMoney(value, currency, locale = 'pt-BR') {
  try {
    return new Intl.NumberFormat(locale, {
      style: 'currency',
      currency,
      maximumFractionDigits: value !== 0 && Math.abs(value) < 1 ? 4 : 2,
    }).format(value);
  } catch {
    return `${formatNumber(value, 2, locale)} ${currency}`;
  }
}

export function formatNumber(value, maximumFractionDigits = 4, locale = 'pt-BR') {
  return new Intl.NumberFormat(locale, { maximumFractionDigits }).format(value);
}

/** Formata uma taxa com número fixo de casas, adequado à magnitude (5,2050 e não 5,205). */
export function formatRate(rate, locale = 'pt-BR') {
  const digits = rateDigits(rate);
  return new Intl.NumberFormat(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(rate);
}

/** Casas decimais adequadas para exibir uma taxa (taxas pequenas precisam de mais). */
export function rateDigits(rate) {
  if (rate >= 100) return 2;
  if (rate >= 1) return 4;
  return 6;
}

/** Resumo da série: variação no período, mínima e máxima. */
export function summarizeSeries(points) {
  if (!Array.isArray(points) || points.length < 2) return null;
  const rates = points.map((point) => point.rate);
  const first = rates[0];
  const last = rates.at(-1);
  return {
    first,
    last,
    min: Math.min(...rates),
    max: Math.max(...rates),
    changePct: ((last - first) / first) * 100,
    start: points[0].date,
    end: points.at(-1).date,
  };
}

/**
 * Gera o atributo `d` de um <path> SVG para a linha do gráfico.
 * Pontos são distribuídos igualmente no eixo X e normalizados no eixo Y.
 */
export function sparklinePath(points, width, height, padding = 4) {
  if (!Array.isArray(points) || points.length < 2) return '';
  const rates = points.map((point) => point.rate);
  const min = Math.min(...rates);
  const max = Math.max(...rates);
  const range = max - min || 1;
  const stepX = (width - padding * 2) / (points.length - 1);

  return rates
    .map((rate, index) => {
      const x = padding + index * stepX;
      const y = height - padding - ((rate - min) / range) * (height - padding * 2);
      return `${index === 0 ? 'M' : 'L'}${x.toFixed(2)},${y.toFixed(2)}`;
    })
    .join(' ');
}
