# InvestIA POC — análise de investimentos com IA

POC educacional para explorar consulta de ações, otimização de carteiras de Markowitz, carteira tangente/CML e CAPM/Beta. O agente chama ferramentas Python determinísticas; o LLM organiza a interação e explica os resultados, não realiza os cálculos financeiros na linguagem natural.

> **Aviso:** projeto acadêmico/educacional, não é recomendação de investimento. Os resultados dependem dos dados e das hipóteses adotadas e não representam garantia de retorno.

## Aplicação

🔗 **https://investia.automaclube.com/**

Aplicação em produção: backend e frontend rodando no **Google Cloud Run** (dois serviços, conforme a seção [Deploy (Cloud Run)](#deploy-cloud-run)). Repositório: https://github.com/Mathezzz/invest-ia

## Stack

- Python 3.12, LangChain `create_agent` e LangGraph API.
- OpenRouter, modelo padrão `~deepseek/deepseek-v4-flash-latest` (configurável em `OPENROUTER_MODEL`).
- `yfinance` para séries históricas do Yahoo Finance.
- API SGS do Banco Central (série 432) para a meta Selic.
- React + Vite + TypeScript, Recharts e `useStream` de `@langchain/react` (API de streaming v2).

## Estrutura

```text
backend/
  finance.py       # provedores e cálculos quantitativos
  agent.py         # tools e agente
  test_finance.py  # testes unitários dos cálculos puros
frontend/
  Dockerfile       # imagem Nginx para servir o React no Cloud Run
  src/App.tsx      # chat e streaming
  src/components/ToolResultView.tsx # Generative UI para retornos das tools
PRD.md             # requisitos do produto
SDD.md             # arquitetura e decisões técnicas
langgraph.json     # registro do grafo para LangGraph API
```

## Executar localmente

### 1. Backend / grafo

Requer Python 3.12 e uma chave do OpenRouter.

```bash
python -m venv .venv
# Windows PowerShell:
.venv\Scripts\Activate.ps1
# Linux/macOS:
# source .venv/bin/activate

pip install -e .
copy .env.example .env   # Windows; em Linux/macOS use cp .env.example .env
# Edite .env e defina OPENROUTER_API_KEY

# Windows PowerShell:
scripts\run-backend.ps1
# ou manualmente:
.venv\Scripts\langgraph dev --host 127.0.0.1 --no-browser
```

O servidor local do LangGraph fica em `http://localhost:2024` e o health check padrão do LangGraph é o `GET /ok` (endpoint canônico, usado pelo CLI e pelo Studio). O `assistantId` no frontend deve corresponder a `investment_agent`, registrado em `langgraph.json`.

### 2. Frontend

Em outro terminal:

```bash
cd frontend
npm install
copy .env.example .env.local   # Windows; em Linux/macOS use cp .env.example .env.local
npm run dev
```

O frontend espera `VITE_LANGGRAPH_API_URL=http://localhost:2024`. Se o servidor estiver em outro endereço, altere essa variável.

### 3. Testes

Na raiz do projeto:

```bash
pytest
```

Os testes unitários não precisam de chamadas externas de mercado.

## Exemplos de perguntas

- “Consulte PETR4.SA para o período de 2 anos e explique o beta.”
- “Otimize uma carteira com PETR4.SA, VALE3.SA e ITUB4.SA usando Markowitz.”
- “Mostre a CML para essa carteira e explique o peso do ativo sem risco.”
- “Calcule o beta e o retorno esperado pelo CAPM de PETR4.SA e VALE3.SA.”

Use tickers compatíveis com Yahoo Finance, por exemplo `PETR4.SA`. A ferramenta tenta acrescentar `.SA` quando o sufixo está ausente. O benchmark padrão é `^BVSP`.

## Fórmulas e convenções

- Retornos diários simples sobre preços ajustados.
- Retorno esperado anualizado: média aritmética diária × 252.
- Volatilidade anualizada: desvio-padrão diário × √252.
- Covariância anualizada: covariância diária × 252.
- Beta estimado por covariância do retorno excedente do ativo com o retorno excedente do mercado, dividida pela variância do retorno excedente do mercado.
- CAPM: `E[Ri] = Rf + βi × (E[Rm] − Rf)`.
- Sharpe: `(E[Rp] − Rf) / σp`.
- CML: `E[Rp] = Rf + [(E[RT] − Rf) / σT] × σp`, em que `T` é a carteira tangente estimada pelo maior Sharpe entre os ativos disponíveis.

O otimizador é long-only (pesos entre 0 e 100%, soma dos pesos igual a 100%). A SELIC usada para os retornos esperados e o Sharpe é a última meta disponível; na regressão, a taxa diária aproximada é construída com a série histórica 432 e convertida por `(1 + Selic_anual) ** (1/252) - 1`.

## Limitações conhecidas

1. `yfinance` usa interfaces públicas não oficiais do Yahoo Finance e a própria documentação destina seu uso a pesquisa/uso pessoal. Verifique termos e permissões antes de expor publicamente ou comercializar.
2. A série SGS 432 é a **meta Selic** em % a.a., não a rentabilidade efetiva diária de um investimento em Tesouro Selic.
3. A carteira tangente otimizada no conjunto de ações escolhido não é a carteira de mercado observável. O IBOVESPA é usado como proxy do mercado para Beta/CAPM.
4. Dados ausentes, janelas curtas, eventos corporativos e mudanças de ticker podem impactar resultados. Sempre mostrar período, data mais recente e fonte.
5. Para produção, adicionar cache com validade curta, limites de chamadas, telemetria, tratamento de rate limit e política/licença de dados.
6. Não há autenticação por usuário (há apenas uma chave de API `x-api-key` compartilhada, injetada pelo nginx), nem persistência de carteiras do usuário, backtesting ou recomendação personalizada nesta POC.

## Deploy (Cloud Run)

Aplicação publicada: **https://investia.automaclube.com/** (frontend e backend no Cloud Run).

Dois serviços no Cloud Run, sem banco de dados (runtime in-memory do LangGraph):

1. **`investia-backend`** — imagem `python:3.12-slim` (`Dockerfile` na raiz) que roda o
   `serve.py` (entrypoint do `langgraph_api.cli.main()` com `LANGGRAPH_RUNTIME_EDITION=inmem`).
   Não precisa de `POSTGRES_URI`/Cloud SQL. O serviço é privado via IAM (sem
   `--allow-unauthenticated`) e também valida `x-api-key` (`backend/auth.py`),
   rejeitando chamadas sem token IAM válido e sem a chave.
2. **`investia-frontend`** — SPA React servida pelo nginx (`frontend/Dockerfile`). O nginx
   **faz o proxy dos endpoints `/threads`, `/assistants`, `/info`, `/ok` para o backend** e
   injeta o header `x-api-key` server-side via `envsubst` (`frontend/nginx.conf.template`),
   então a chave **nunca aparece no bundle do browser**. Por isso o frontend usa a própria
   origem (`window.location.origin`) e não há CORS.

Deploy automatizado:

```powershell
scripts\deploy.ps1 -OpenRouterApiKey "sk-..." -InvestiaApiKey "chave-alta-entropia"
```

Variáveis de ambiente no Cloud Run (sem Secret Manager — coloque as secrets direto nas
variáveis do serviço):

- Backend: `OPENROUTER_API_KEY`, `OPENROUTER_MODEL=~deepseek/deepseek-v4-flash-latest`,
  `INVESTIA_API_KEY`, `LANGGRAPH_AUTH_TYPE=noop`, `LANGGRAPH_RUNTIME_EDITION=inmem`.
- Frontend: `BACKEND_URL=https://<backend-url>`, `INVESTIA_API_KEY` (mesma chave do backend).

**Limitação da POC:** como não há banco, o histórico de conversas fica na memória da
instância (some se o Cloud Run reiniciar/escalar). Use `--max-instances 1`. Persistência
real (Supabase/Postgres) fica para uma fase futura. Health check padrão do LangGraph: `GET /ok`.

Consulte as documentações oficiais antes do deploy, pois comandos e variáveis do self-hosted LangGraph API evoluem:
- Cloud Run: https://docs.cloud.google.com/run/docs
- LangGraph deployment: https://docs.langchain.com/langsmith/deployment
- LangChain React SDK / useStream: https://reference.langchain.com/javascript/langchain-react/use-stream
