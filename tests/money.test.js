import { describe, it, expect } from 'vitest';
import {
  parseAmount,
  convert,
  formatMoney,
  rateDigits,
  formatRate,
  summarizeSeries,
  sparklinePath,
  AmountError,
} from '../src/money.js';

describe('parseAmount', () => {
  it.each([
    ['100', 100],
    ['1.234,56', 1234.56],
    ['1,234.56', 1234.56],
    ['1234.56', 1234.56],
    ['1,5', 1.5],
    ['1.500', 1500],
    ['1.000.000', 1000000],
    ['1,000,000', 1000000],
    ['0,99', 0.99],
    [' R$ 50 ', 50],
    ['$ 10.5', 10.5],
    ['.5', 0.5],
    ['0', 0],
  ])('"%s" → %s', (input, expected) => {
    expect(parseAmount(input)).toBe(expected);
  });

  it('rejeita vazio', () => {
    expect(() => parseAmount('')).toThrow('Informe um valor');
    expect(() => parseAmount('   ')).toThrow(AmountError);
  });

  it('rejeita negativos', () => {
    expect(() => parseAmount('-5')).toThrow('O valor não pode ser negativo');
  });

  it('rejeita letras e símbolos estranhos', () => {
    expect(() => parseAmount('12abc')).toThrow('Use apenas números, vírgula e ponto');
    expect(() => parseAmount('1e5')).toThrow(AmountError);
  });

  it('rejeita formatos ambíguos ou quebrados', () => {
    expect(() => parseAmount('1,2,3')).toThrow('Valor em formato inválido');
    expect(() => parseAmount('1..2')).toThrow(AmountError);
    expect(() => parseAmount(',')).toThrow(AmountError);
  });

  it('rejeita valores acima do limite', () => {
    expect(() => parseAmount('9999999999999')).toThrow('Valor acima do limite suportado');
  });
});

describe('convert', () => {
  it('multiplica pela cotação sem ruído de ponto flutuante', () => {
    expect(convert(100, 5.3124)).toBe(531.24);
    expect(convert(0.1, 3)).toBe(0.3);
  });

  it('valida as entradas', () => {
    expect(() => convert(-1, 5)).toThrow(RangeError);
    expect(() => convert(1, 0)).toThrow(RangeError);
    expect(() => convert(NaN, 1)).toThrow(RangeError);
  });
});

describe('formatMoney', () => {
  it('formata moedas conhecidas no padrão brasileiro', () => {
    expect(formatMoney(1234.5, 'BRL')).toBe('R$ 1.234,50');
    expect(formatMoney(10, 'USD')).toBe('US$ 10,00');
  });

  it('mostra mais casas em valores menores que 1', () => {
    expect(formatMoney(0.1882, 'USD')).toBe('US$ 0,1882');
  });

  it('cai para o código quando a moeda não é reconhecida pelo Intl', () => {
    expect(formatMoney(5, 'XX1')).toBe('5 XX1');
  });
});

describe('rateDigits', () => {
  it('ajusta casas decimais à magnitude', () => {
    expect(rateDigits(150)).toBe(2);
    expect(rateDigits(5.3)).toBe(4);
    expect(rateDigits(0.0021)).toBe(6);
  });
});

describe('formatRate', () => {
  it('mantém casas fixas conforme a magnitude', () => {
    expect(formatRate(5.205)).toBe('5,2050');
    expect(formatRate(0.18824)).toBe('0,188240');
    expect(formatRate(152.3)).toBe('152,30');
  });
});

describe('summarizeSeries', () => {
  const series = [
    { date: '2026-11-01', rate: 5 },
    { date: '2026-11-02', rate: 4.8 },
    { date: '2026-11-03', rate: 5.5 },
  ];

  it('calcula variação, mínima e máxima', () => {
    expect(summarizeSeries(series)).toEqual({
      first: 5,
      last: 5.5,
      min: 4.8,
      max: 5.5,
      changePct: 10,
      start: '2026-11-01',
      end: '2026-11-03',
    });
  });

  it('exige ao menos dois pontos', () => {
    expect(summarizeSeries([series[0]])).toBeNull();
    expect(summarizeSeries(null)).toBeNull();
  });
});

describe('sparklinePath', () => {
  it('posiciona o menor valor embaixo e o maior em cima', () => {
    const path = sparklinePath(
      [
        { rate: 1 },
        { rate: 3 },
      ],
      100,
      50,
      0,
    );
    expect(path).toBe('M0.00,50.00 L100.00,0.00');
  });

  it('desenha linha reta quando todos os valores são iguais', () => {
    expect(sparklinePath([{ rate: 2 }, { rate: 2 }], 10, 10, 0)).toBe('M0.00,10.00 L10.00,10.00');
  });

  it('devolve vazio com poucos pontos', () => {
    expect(sparklinePath([{ rate: 1 }], 10, 10)).toBe('');
  });
});
