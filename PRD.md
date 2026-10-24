# PRD — InvestIA POC

**Versão:** 0.1  
**Status:** proposta para MVP educacional  
**Público-alvo:** estudantes e pessoas interessadas em visualizar conceitos de Engenharia Econômica e Finanças.

## 1. Visão do produto

Construir uma aplicação web conversacional que consulta séries históricas de ações e explica, por meio de cálculos reproduzíveis, risco e retorno, diversificação de carteiras, carteira tangente, Linha do Mercado de Capitais (CML), Beta e CAPM.

O valor da POC está na integração entre agente, ferramentas quantitativas, fontes de dados de mercado e interface que apresenta gráficos e indicadores contextualizados.

## 2. Objetivos

1. Demonstrar orquestração de ferramentas com LangChain/LangGraph.
2. Calcular os indicadores com funções Python determinísticas e testáveis.
3. Comparar ativos e carteiras utilizando IBOVESPA como proxy de mercado e meta Selic como proxy educacional de taxa livre de risco.
4. Exibir resultados em cards e gráficos dentro da experiência conversacional.
5. Ser publicável como projeto de portfólio e deployável em Cloud Run.

## 3. Não objetivos

- Recomendar compra ou venda de ativos.
- Prometer retornos ou prever preços.
- Construir uma corretora, executar ordens ou custodiar dados bancários.
- Garantir precisão institucional/contábil dos dados.
- Incluir fundamentos financeiros, notícias, valuation, backtesting, perfil de investidor ou persistência de carteiras na primeira versão.

## 4. Personas e principais jornadas

### Jornada A — analisar um ativo

O usuário pergunta sobre um ticker. O agente consulta os preços ajustados e a Selic, calcula retorno histórico anualizado, volatilidade, Beta versus IBOVESPA e retorno esperado pelo CAPM. A interface mostra cards para métricas e gráfico histórico de preços.

### Jornada B — otimizar uma carteira

O usuário informa dois ou mais tickers e a janela histórica. O agente calcula a fronteira eficiente aproximada, a carteira de variância mínima e a carteira de maior Sharpe sob restrição long-only. A interface mostra os pesos e a fronteira risco-retorno.

### Jornada C — adicionar ativo sem risco

O usuário solicita a CML. A ferramenta usa a carteira tangente estimada na jornada B e a meta Selic. A interface apresenta a CML, a fronteira eficiente e as métricas da carteira tangente.

### Jornada D — CAPM e Beta

O agente estima o Beta de cada ativo contra o IBOVESPA e calcula o retorno esperado pela equação CAPM. Um gráfico da SML relaciona Beta e retorno esperado. O agente deve explicar que a CML e a SML são linhas distintas.

## 5. Requisitos funcionais

| ID | Requisito | Critério de aceite |
|---|---|---|
| RF-01 | Consultar ativo | Para um ticker válido, retorna preço/histórico, data mais recente e métricas; para ticker inválido, explica o erro sem inventar dados. |
| RF-02 | Otimizar Markowitz | Recebe 2–8 tickers, janela histórica e devolve pesos que somam 1, com cada peso entre 0 e 1. |
| RF-03 | Calcular carteira tangente/CML | Retorna taxa livre de risco utilizada, retorno e volatilidade da carteira tangente, razão de Sharpe e pontos da CML. |
| RF-04 | Calcular CAPM/Beta | Retorna Beta, retorno esperado de CAPM, retorno de mercado estimado e taxa livre de risco usada. |
| RF-05 | Exibir Generative UI | Resultados das tools são renderizados em cards/gráficos apropriados, não apenas como JSON em texto. |
| RF-06 | Streaming | A resposta do agente aparece progressivamente pelo `useStream`. |
| RF-07 | Transparência metodológica | Tela e resposta exibem fonte, período, data do último pregão e principais hipóteses. |
| RF-08 | Segurança básica | Chaves do OpenRouter ficam somente no backend; erros e dados externos são tratados como entrada não confiável. |
| RF-09 | Limites | Otimização valida 2–8 ativos, janela permitida e dados suficientes antes de calcular. |

## 6. Requisitos não funcionais

- **NFR-01 — Reprodutibilidade:** cálculos financeiros não podem ser feitos pelo LLM; as fórmulas devem estar implementadas em Python e cobertas por testes.
- **NFR-02 — Latência:** uma análise deve evitar requisições redundantes; implementar timeout e, numa fase posterior, cache com TTL.
- **NFR-03 — Robustez:** tratar histórico insuficiente, ticker sem dados, dados desalinhados, denominador de Beta próximo de zero e falha de APIs.
- **NFR-04 — Observabilidade:** registrar duração e falhas por tool, sem registrar API keys.
- **NFR-05 — Escalabilidade:** serviços containerizados em Cloud Run; persistência do LangGraph fora do filesystem efêmero da instância.
- **NFR-06 — Clareza:** exibir porcentagem, período, benchmark e premissas em todos os indicadores.
- **NFR-07 — Segurança financeira:** avisar que é uma POC educacional, sem recomendação de investimento.

## 7. Escopo do MVP

Incluído: consulta histórica, cálculo de Beta/CAPM, Markowitz long-only, carteira tangente/CML, quatro tools, chat com streaming e componentes de visualização.

Fora do MVP: autenticação, perfis de usuário, carteiras salvas, exportação PDF, análise fundamentalista, dividendos explícitos para fontes que não ajustem o histórico, portfólio internacional, short selling, custos tributários e backtesting.

## 8. Métricas de sucesso

- Todos os testes unitários de fórmulas passam.
- Carteira otimizada respeita soma dos pesos e limites.
- Respostas incluem a janela e fonte de dados.
- Pelo menos 4 tipos de visualização são usados (preços, alocação, fronteira eficiente/CML e SML/Beta).
- Falha de consulta não resulta em números inventados.

## 9. Riscos e decisões

- Dados Yahoo Finance podem mudar ou limitar acesso; abstrair a fonte em `finance.py`.
- Meta Selic não equivale à taxa efetivamente recebida num instrumento financeiro; descrever como proxy.
- CML depende da carteira tangente e do pressuposto de empréstimo/aplicação à mesma taxa; deixar explícito.
- Estimativas históricas são sensíveis à janela e não são previsões garantidas.
- O endpoint LangGraph deve ser protegido antes de ser exposto publicamente para evitar abuso de chamadas e custos de LLM.
