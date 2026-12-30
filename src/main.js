import './style.css';
import { createRatesClient, RatesError, DEFAULT_BASE_URL } from './api.js';
import { createCache } from './cache.js';
import {
  parseAmount,
  convert,
  formatMoney,
  formatNumber,
  formatRate,
  summarizeSeries,
  sparklinePath,
  AmountError,
} from './money.js';

const HOUR = 60 * 60 * 1000;
const TTL = { currencies: 24 * HOUR, rate: HOUR, series: 6 * HOUR };
const PREFS_KEY = 'currency-converter:prefs';
const SERIES_DAYS = 30;

const client = createRatesClient({ baseUrl: import.meta.env.VITE_RATES_API_URL || DEFAULT_BASE_URL });
const cache = createCache();
const currencyNames = new Intl.DisplayNames(['pt-BR'], { type: 'currency' });

const $ = (selector) => document.querySelector(selector);
const el = {
  app: $('#app'),
  amount: $('#amount'),
  amountError: $('#amount-error'),
  from: $('#from'),
  to: $('#to'),
  swap: $('#swap'),
  resultFrom: $('#result-from'),
  resultValue: $('#result-value'),
  resultRates: $('#result-rates'),
  rateDate: $('#rate-date'),
  cacheBadge: $('#cache-badge'),
  banner: $('#banner'),
  bannerText: $('#banner-text'),
  retry: $('#retry'),
  quick: document.querySelector('.quick'),
  trendPair: $('#trend-pair'),
  trendChange: $('#trend-change'),
  chart: $('#chart'),
  chartLine: $('#chart-line'),
  chartArea: $('#chart-area'),
  chartMessage: $('#chart-message'),
  statMin: $('#stat-min'),
  statMax: $('#stat-max'),
  statRange: $('#stat-range'),
};

const state = {
  currencies: null,
  rate: null, // { base, target, rate, date, stale, savedAt }
  series: null,
  requestId: 0,
  retryAction: null,
};

const dateFormatter = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'UTC' });
const shortDate = new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'UTC' });
const dateTime = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });

const formatISODate = (iso, formatter = dateFormatter) => formatter.format(new Date(`${iso}T00:00:00Z`));

function currencyLabel(code, fallbackName) {
  let name = fallbackName;
  try {
    const localized = currencyNames.of(code);
    if (localized && localized !== code) name = localized;
  } catch {
    // Mantém o nome em inglês vindo da API.
  }
  return `${code} — ${name}`;
}

/* ---------- Preferências ---------- */

function loadPrefs() {
  try {
    const prefs = JSON.parse(localStorage.getItem(PREFS_KEY) ?? '{}');
    return {
      amount: typeof prefs.amount === 'string' ? prefs.amount : '100',
      from: typeof prefs.from === 'string' ? prefs.from : 'USD',
      to: typeof prefs.to === 'string' ? prefs.to : 'BRL',
    };
  } catch {
    return { amount: '100', from: 'USD', to: 'BRL' };
  }
}

function savePrefs() {
  try {
    localStorage.setItem(
      PREFS_KEY,
      JSON.stringify({ amount: el.amount.value, from: el.from.value, to: el.to.value }),
    );
  } catch {
    // Preferências são conveniência; falhar aqui não afeta a conversão.
  }
}

/* ---------- Avisos ---------- */

function showBanner(message, retryAction) {
  el.bannerText.textContent = message;
  el.banner.hidden = false;
  state.retryAction = retryAction;
}

function hideBanner() {
  el.banner.hidden = true;
  state.retryAction = null;
}

function errorMessage(error) {
  return error instanceof RatesError ? error.message : 'Algo deu errado ao buscar as cotações.';
}

/* ---------- Dados com cache ---------- */

/**
 * Busca com cache: usa o dado fresco se houver; senão consulta a API e,
 * se a API falhar, recorre ao último valor salvo (marcado como `stale`).
 */
async function cached(key, ttl, fetcher) {
  const hit = cache.get(key, ttl);
  if (hit?.fresh) return { value: hit.value, stale: false, savedAt: hit.savedAt };
  try {
    const value = await fetcher();
    cache.set(key, value);
    return { value, stale: false, savedAt: Date.now() };
  } catch (error) {
    if (hit) return { value: hit.value, stale: true, savedAt: hit.savedAt, error };
    throw error;
  }
}

/* ---------- Moedas ---------- */

function fillSelect(select, selected) {
  const options = Object.entries(state.currencies)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([code, name]) => new Option(currencyLabel(code, name), code, false, code === selected));
  select.replaceChildren(...options);
  select.disabled = false;
}

async function loadCurrencies() {
  hideBanner();
  el.app.dataset.state = 'loading';
  try {
    const { value } = await cached('currencies', TTL.currencies, () => client.getCurrencies());
    state.currencies = value;
    const prefs = loadPrefs();
    const pick = (code, fallback) => (code in value ? code : fallback in value ? fallback : Object.keys(value)[0]);
    el.amount.value = prefs.amount;
    fillSelect(el.from, pick(prefs.from, 'USD'));
    fillSelect(el.to, pick(prefs.to, 'BRL'));
    await refreshPair();
  } catch (error) {
    el.app.dataset.state = 'error';
    el.rateDate.textContent = 'Cotação indisponível';
    setResult('—');
    el.resultRates.textContent = '';
    el.chartMessage.textContent = 'Histórico indisponível';
    showBanner(`Não foi possível carregar a lista de moedas. ${errorMessage(error)}`, loadCurrencies);
  }
}

/* ---------- Cotação e histórico ---------- */

async function refreshPair() {
  const from = el.from.value;
  const to = el.to.value;
  const requestId = ++state.requestId;
  hideBanner();
  savePrefs();

  el.app.dataset.state = 'loading';
  el.trendPair.textContent = `${from} → ${to}`;
  setChartMessage('Carregando histórico…');

  const ratePromise = cached(`rate:${from}-${to}`, TTL.rate, () => client.getLatestRate(from, to));
  const start = new Date(Date.now() - SERIES_DAYS * 24 * HOUR);
  const seriesPromise = cached(`series:${from}-${to}`, TTL.series, () => client.getSeries(from, to, start));

  try {
    const result = await ratePromise;
    if (requestId !== state.requestId) return; // o usuário já trocou de par
    state.rate = { ...result.value, stale: result.stale, savedAt: result.savedAt };
    el.app.dataset.state = 'ready';
    renderConversion();
  } catch (error) {
    if (requestId !== state.requestId) return;
    state.rate = null;
    el.app.dataset.state = 'error';
    renderConversion();
    showBanner(`Não foi possível obter a cotação ${from} → ${to}. ${errorMessage(error)}`, refreshPair);
  }

  try {
    const result = await seriesPromise;
    if (requestId !== state.requestId) return;
    state.series = result.value;
    renderTrend();
  } catch {
    if (requestId !== state.requestId) return;
    state.series = null;
    renderTrend();
  }
}

/* ---------- Renderização ---------- */

function setResult(text) {
  el.resultValue.textContent = text;
  el.resultValue.dataset.empty = String(text === '—');
}

function renderConversion() {
  const from = el.from.value;
  const to = el.to.value;
  el.amountError.textContent = '';
  el.amount.removeAttribute('aria-invalid');

  let amount;
  try {
    amount = parseAmount(el.amount.value);
  } catch (error) {
    if (!(error instanceof AmountError)) throw error;
    el.amountError.textContent = error.message;
    el.amount.setAttribute('aria-invalid', 'true');
    el.resultFrom.innerHTML = '&nbsp;';
    setResult('—');
    return;
  }

  const rate = state.rate;
  if (!rate || rate.base !== from || rate.target !== to) {
    el.resultFrom.textContent = formatMoney(amount, from);
    setResult('—');
    el.resultRates.textContent = '';
    el.rateDate.textContent = 'Cotação indisponível';
    el.cacheBadge.hidden = true;
    return;
  }

  el.resultFrom.textContent = `${formatMoney(amount, from)} =`;
  setResult(formatMoney(convert(amount, rate.rate), to));
  el.resultRates.textContent =
    from === to
      ? 'Mesma moeda nos dois lados'
      : `1 ${from} = ${formatRate(rate.rate)} ${to} · 1 ${to} = ${formatRate(1 / rate.rate)} ${from}`;
  el.rateDate.textContent = `Cotação de referência de ${formatISODate(rate.date)}`;
  el.cacheBadge.hidden = !rate.stale;
  if (rate.stale) {
    el.cacheBadge.textContent = `Offline · cotação salva em ${dateTime.format(rate.savedAt)}`;
  }
}

function setChartMessage(message) {
  el.chart.dataset.empty = 'true';
  el.chartMessage.textContent = message;
  el.chartLine.setAttribute('d', '');
  el.chartArea.setAttribute('d', '');
  el.trendChange.textContent = '';
  el.trendChange.removeAttribute('data-direction');
  el.statMin.textContent = '—';
  el.statMax.textContent = '—';
  el.statRange.textContent = '—';
}

function renderTrend() {
  if (el.from.value === el.to.value) return setChartMessage('Escolha duas moedas diferentes');
  const summary = summarizeSeries(state.series);
  if (!summary) return setChartMessage('Histórico indisponível no momento');

  const width = 320;
  const height = 140;
  const line = sparklinePath(state.series, width, height, 6);
  el.chartLine.setAttribute('d', line);
  el.chartArea.setAttribute('d', `${line} L${width - 6},${height} L6,${height} Z`);
  el.chart.dataset.empty = 'false';

  const sign = summary.changePct > 0 ? '+' : '';
  el.trendChange.textContent = `${sign}${formatNumber(summary.changePct, 2)}%`;
  el.trendChange.dataset.direction = summary.changePct > 0 ? 'up' : summary.changePct < 0 ? 'down' : 'flat';
  el.statMin.textContent = formatRate(summary.min);
  el.statMax.textContent = formatRate(summary.max);
  el.statRange.textContent = `${formatISODate(summary.start, shortDate)} – ${formatISODate(summary.end, shortDate)}`;
}

/* ---------- Eventos ---------- */

el.amount.addEventListener('input', () => {
  renderConversion();
  savePrefs();
});

el.from.addEventListener('change', refreshPair);
el.to.addEventListener('change', refreshPair);

el.swap.addEventListener('click', () => {
  if (el.from.disabled) return;
  [el.from.value, el.to.value] = [el.to.value, el.from.value];
  el.swap.classList.toggle('swap--turned');
  refreshPair();
});

el.quick.addEventListener('click', (event) => {
  const chip = event.target.closest('[data-pair]');
  if (!chip || el.from.disabled) return;
  const [from, to] = chip.dataset.pair.split('-');
  if (!(from in state.currencies) || !(to in state.currencies)) return;
  el.from.value = from;
  el.to.value = to;
  refreshPair();
});

el.retry.addEventListener('click', () => state.retryAction?.());

window.addEventListener('online', () => {
  if (state.rate?.stale || !state.rate) (state.currencies ? refreshPair : loadCurrencies)();
});

loadCurrencies();
