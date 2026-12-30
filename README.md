![Câmbio — Conversor de Moedas](.github/banner.png)

# Câmbio — Conversor de Moedas

[![Testes](https://github.com/CodeWhispering/currency-converter/actions/workflows/testes.yml/badge.svg)](https://github.com/CodeWhispering/currency-converter/actions/workflows/testes.yml)

Conversor de moedas com **cotações reais de referência do Banco Central Europeu**, gráfico de tendência dos últimos 30 dias e **funcionamento offline** com a última cotação salva.

![Conversor de moedas — desktop](screenshots/desktop.png)

## O problema

Para saber quanto vale um valor em outra moeda, muita gente abre um buscador, que não mostra de quando é a cotação nem como ela andou nos últimos dias. Este app mostra o valor convertido, a data da taxa usada, a taxa inversa e a variação recente. E, se a internet cair, continua funcionando com a última cotação conhecida, sinalizando isso com clareza.

## Funcionalidades

- Conversão em tempo real entre ~30 moedas suportadas pelo BCE
- Nomes das moedas em português via `Intl.DisplayNames` ("USD — Dólar americano")
- Entrada flexível: aceita `1.234,56`, `1234.56`, `1,5` e `R$ 50`
- Taxa direta e inversa com casas decimais ajustadas à magnitude
- **Gráfico de 30 dias** em SVG puro, com variação percentual, mínima e máxima
- Pares rápidos (USD→BRL, EUR→BRL…) e botão para inverter as moedas
- **Cache com prazo de validade**: lista de moedas (24 h), cotação (1 h) e histórico (6 h)
- **Modo offline**: sem rede, usa a última cotação salva e exibe um selo com data e hora
- Mensagens de erro específicas (sem conexão, tempo esgotado, erro HTTP, resposta inválida) com botão "Tentar novamente"
- Timeout de 8 s por requisição (`AbortController`)
- Proteção contra *race condition*: se o usuário trocar de par durante o carregamento, respostas antigas são descartadas
- Lembra o último valor e o par escolhido
- Responsivo e acessível (`aria-live`, `aria-invalid`, foco visível)

## Tecnologias

- **JavaScript (ES Modules)**, sem framework
- **Vite** e **Vitest**
- **Fetch API** + `AbortController`
- **Intl API** (`NumberFormat`, `DisplayNames`, `DateTimeFormat`)
- SVG para o gráfico, sem bibliotecas
- API pública [Frankfurter](https://frankfurter.dev) (gratuita, sem chave)

## Fonte dos dados

As cotações vêm da API **Frankfurter**, que publica as taxas de referência do Banco Central Europeu. Essas taxas:

- São atualizadas uma vez por dia útil (por volta das 16h, horário da Europa Central)
- Não incluem o *spread* de bancos e casas de câmbio, por isso servem como referência, não como preço de compra

Endpoints usados:

| Uso | Endpoint |
|---|---|
| Lista de moedas | `GET /v1/currencies` |
| Cotação atual | `GET /v1/latest?base=USD&symbols=BRL` |
| Série histórica | `GET /v1/2026-11-01..?base=USD&symbols=BRL` |

## Estrutura

```
currency-converter/
├── index.html
├── public/favicon.svg
├── src/
│   ├── api.js     # Cliente HTTP: timeout, validação de resposta e erros tipados
│   ├── cache.js   # Cache com TTL que preserva dados vencidos para uso offline
│   ├── money.js   # Leitura de valores, conversão, formatação e estatísticas (puro)
│   ├── main.js    # Estado da interface e renderização
│   └── style.css
├── tests/         # Testes Vitest (API com fetch simulado, cache e cálculos)
├── screenshots/
└── .env.example
```

## Instalação

> **No Windows:** dois cliques em `iniciar.bat` instalam as dependências (só na primeira vez) e abrem o projeto.

Requisitos: **Node.js 20+** e npm.

```bash
git clone https://github.com/CodeWhispering/currency-converter.git
cd currency-converter
npm install
```

### Configuração (opcional)

A API não exige chave. Para apontar para outra instância da Frankfurter (ela é open source e pode rodar via Docker), copie o arquivo de exemplo:

```bash
# Windows (PowerShell)
Copy-Item .env.example .env
# Linux/macOS
cp .env.example .env
```

| Variável | Padrão | Descrição |
|---|---|---|
| `VITE_RATES_API_URL` | `https://api.frankfurter.dev/v1` | URL base da API de cotações |

## Execução

```bash
npm run dev       # http://localhost:5173
npm run build
npm run preview
```

## Testes

```bash
npm test
```

Os testes não acessam a internet: o `fetch` é injetado no cliente da API, o que permite simular respostas válidas, erros HTTP, JSON inválido, falha de rede e timeout. Também são testados o cache (prazo, dados corrompidos, storage indisponível), a leitura de valores em vários formatos, a conversão, a formatação e o cálculo do gráfico.

## Exemplos de uso

| Valor digitado | De → Para | Exibido |
|---|---|---|
| `100` | USD → BRL | `R$ 531,24` (com taxa 5,3124) |
| `1.250,00` | USD → BRL | `R$ 6.640,50` |
| `12abc` | — | "Use apenas números, vírgula e ponto" |
| sem internet | par já consultado | valor convertido + selo "Offline · cotação salva em …" |

## Capturas de tela

| Mobile | Erro de conexão | Validação |
|---|---|---|
| ![Mobile](screenshots/mobile.png) | ![Erro](screenshots/error-state.png) | ![Validação](screenshots/validation.png) |

> As capturas foram geradas em um ambiente de teste automatizado, sem acesso à internet, com respostas da API simuladas no formato oficial. Por isso os valores das cotações e do gráfico são ilustrativos. Ao rodar `npm run dev`, o app usa as cotações reais.

## Licença

MIT
