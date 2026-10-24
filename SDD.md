# SDD — Software Design Description: InvestIA POC

**Versão:** 0.1  
**Arquitetura-alvo:** React + LangGraph API + ferramentas Python + dados externos; serviços containerizados no Cloud Run.

## 1. Decisões arquiteturais

### 1.1 O LLM não é a calculadora

O LLM interpreta a pergunta, escolhe as ferramentas e explica os resultados. Preços, retornos, covariância, otimização, Beta, CAPM e CML são calculados em código determinístico. Ferramentas devolvem JSON serializado para a UI interpretar com segurança.

### 1.2 `useStream` exige um contrato de streaming compatível

Para evitar inventar um SSE customizado e incompatível com o SDK, o frontend usa `useStream` de `@langchain/react` (protocolo v2) apontando à API de execução compatível do LangGraph (localmente `langgraph dev`, com versões compatíveis entre servidor e SDK). A API do LangGraph publica o grafo registrado em `langgraph.json` com o ID `investment_agent`.

### 1.3 Provedores de dados

- **Preços:** `yfinance`, com `auto_adjust=True`, ticker padrão de ações brasileiras `TICKER.SA`, benchmark `^BVSP`.
- **Livre de risco:** API SGS do Banco Central, série 432 (meta Selic, percentual ao ano).
- Os provedores ficam encapsulados em funções Python e podem ser trocados por Brapi ou fonte licenciada sem alterar as fórmulas.

## 2. Componentes

```mermaid
flowchart LR
  U[Usuário] --> FE[React + Generative UI]
  FE -->|useStream / SSE| LG[LangGraph API]
  LG --> A[Agente LangChain]
  A --> T1[consultar_acao]
  A --> T2[otimizar_carteira_markowitz]
  A --> T3[calcular_cml]
  A --> T4[calcular_capm_beta]
  T1 --> F[finance.py]
  T2 --> F
  T3 --> F
  T4 --> F
  F --> Y[Yahoo Finance / yfinance]
  F --> B[BCB SGS série 432]
  T1 --> LG
  T2 --> LG
  T3 --> LG
  T4 --> LG
  LG --> FE
```

### Componentes de aplicação

| Componente | Responsabilidade |
|---|---|
| `backend/finance.py` | Normalizar tickers; consultar preços e SELIC; implementar fórmulas e otimização. |
| `backend/agent.py` | Declarar ferramentas, configurar modelo OpenRouter e prompt de sistema. |
| LangGraph API | Expor o grafo e streaming consumido pelo `useStream`; threads/checkpoints conforme configuração de deploy. |
| `frontend/src/App.tsx` | Chat, streaming, submissão de mensagens e estado da conversa. |
| `ToolResultView.tsx` | Converter resultados estruturados de tools em cards, tabelas e gráficos. |

## 3. Contratos das tools

### `consultar_acao(ticker, period='2y')`

Retorna ticker normalizado, fonte, última data, preço mais recente, retorno anualizado, volatilidade anualizada, Beta, retorno CAPM, alfa aproximado e histórico reduzido para gráfico.

### `otimizar_carteira_markowitz(tickers, period='2y')`

Recebe string CSV de 2 a 8 tickers. Otimiza pesos long-only com soma igual a 1. Retorna carteira tangente aproximada (máximo Sharpe), carteira de variância mínima, fronteira eficiente, matriz de correlação e metadados da janela.

### `calcular_cml(tickers, period='2y')`

Reutiliza o resultado de Markowitz, calcula a inclinação `((E[RT] - Rf) / σT)` e cria pontos `E[Rp] = Rf + inclinação × σp`. Retorna carteira tangente e pontos da linha.

### `calcular_capm_beta(tickers, period='2y')`

Calcula Beta e retorno esperado CAPM por ativo. Retorna pontos da SML, que deve ser plotada com Beta no eixo X e retorno esperado no eixo Y.

## 4. Convenções estatísticas e financeiras

### Dados e retornos

- Preços ajustados diários; `r_t = P_t / P_(t-1) - 1`.
- Remover linhas sem observações em todos os ativos; para otimização usar datas alinhadas completas.
- Anualizar a média aritmética diária por 252; desvio-padrão por `sqrt(252)`; covariância por 252.
- Usar janela uniforme para ativos e benchmark.

### Taxa sem risco

- Fonte: SGS do Banco Central, série 432, meta Selic em % a.a.
- Converter taxa anual para diária por `rf_d = (1 + rf_a) ** (1/252) - 1`.
- Usar última taxa disponível e reportar a data de referência. A série histórica é alinhada por data e preenchida para os pregões.
- Isto é uma aproximação educacional. A meta Selic não equivale à taxa de retorno diária realizada por um investimento específico.

### Beta e CAPM

Estimar a inclinação pela regressão dos excess returns:

`β_i = Cov(r_i - rf_d, r_m - rf_d) / Var(r_m - rf_d)`

`E[R_i] = Rf + β_i × (E[R_m] - Rf)`

`E[R_m]` é estimado pela média aritmética diária do IBOVESPA anualizada. Informar que o IBOVESPA é um proxy de carteira de mercado.

### Markowitz e CML

- `μ = média diária × 252`; `Σ = covariância diária × 252`.
- Maximizar Sharpe sob `0 ≤ w_i ≤ 1` e `Σw_i = 1`. Otimização via SLSQP; a carteira tangente é somente uma aproximação no conjunto de tickers fornecido.
- Calcular fronteira eficiente com problema de variância mínima para vários retornos-alvo factíveis.
- CML relaciona retorno esperado com volatilidade de carteiras eficientes que combinam o ativo sem risco e a carteira tangente.
- SML/CAPM relaciona retorno esperado com Beta. Não confundir CML e SML.

## 5. Modelo e configuração

Variáveis em `.env`:

- `OPENROUTER_API_KEY`: segredo do backend.
- `OPENROUTER_MODEL`: padrão `google/gemini-3.5-flash-lite`, substituível sem mudança de código.
- `VITE_LANGGRAPH_API_URL`: URL do LangGraph API consumida pelo browser.

O modelo atual não deve ser acoplado à lógica financeira. Ferramentas não podem aceitar código executável arbitrário.

## 6. Frontend / Generative UI

A UI tem um renderer por tipo de tool:

- `consultar_acao`: cards de preço, risco, retorno, Beta e linha histórica.
- `otimizar_carteira_markowitz`: cards da carteira tangente/variância mínima, pesos e fronteira eficiente.
- `calcular_cml`: linha CML e comparação com fronteira eficiente.
- `calcular_capm_beta`: cards por ativo e SML.

Verde/vermelho descreve somente o sinal do indicador em relação a zero, nunca recomendação de compra/venda. Beta e volatilidade usam cor neutra. A UI deve apresentar unidades, período e fonte junto ao gráfico.

## 7. Tratamento de erros

- Erro de provedor: apresentar mensagem de indisponibilidade; não preencher com dados inventados.
- Menos que 60 retornos diários válidos: interromper cálculo ou exibir aviso de amostra pequena.
- Variância de mercado próxima de zero: não calcular Beta; retornar erro explicativo.
- Otimização sem convergência: usar mensagem de erro; não reportar pesos inválidos como solução.
- Ativo sem série compatível: informar o ticker rejeitado.
- SELIC indisponível: interromper indicadores que dependem dela, ou permitir consulta de preço sem Beta/CAPM com aviso claro.

## 8. Deploy e operação

### Topologia sugerida

1. Serviço Cloud Run para API do agente LangGraph.
2. Persistência PostgreSQL gerenciada (Cloud SQL ou equivalente) para threads/checkpoints quando habilitados pela configuração LangGraph usada.
3. Serviço Cloud Run para frontend React servido por Nginx, ou hospedagem estática separada.
4. OpenRouter key guardada no Secret Manager e injetada no backend; nunca expor ao Vite/browser.
5. Cloud Logging para logs estruturados e alertas de erros/latência.

Cloud Run é stateless; não depender de filesystem local para estado durável. Limitar concorrência e timeout de acordo com as requisições de dados e LLM. CORS deve permitir apenas o domínio do frontend. Adicionar rate limiting/autenticação antes de abrir o endpoint ao público.

## 9. Estratégia de testes

- Unitários: Beta em séries sintéticas; anualização; soma de pesos; bounds long-only; fórmula CAPM; inclinação CML.
- Integração: consultar ativo e Selic usando provedores reais (opcional/separado de CI).
- Contrato: validar JSON de cada tool com esquema estável e dados essenciais.
- UI: um fixture por tool para garantir renderização de cards/gráficos.
- Deploy smoke test: health da API, tool calling, streaming progressivo e funcionamento da URL de dados.

## 10. Próximos incrementos

1. Cache TTL e provedor Brapi/contratado.
2. Persistir carteiras e permitir comparar diferentes janelas.
3. Sensibilidade de pesos ao período e taxa livre de risco.
4. Backtesting com custos de transação e avaliação fora da amostra.
5. Relatório exportável e fontes/citações de dados no painel.
