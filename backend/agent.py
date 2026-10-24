"""LangChain agent and finance tools exposed by the LangGraph API."""
from __future__ import annotations

import json
import os

from langchain.agents import create_agent
from langchain_core.tools import tool
from langchain_openai import ChatOpenAI

from backend.finance import analyze_asset, calculate_capm, calculate_cml, optimize_portfolio


def _json(data: dict) -> str:
    return json.dumps(data, ensure_ascii=False, separators=(",", ":"))


@tool
def consultar_acao(ticker: str, period: str = "2y") -> str:
    """Consulta um ativo, seu histórico, volatilidade, Beta e retorno esperado pelo CAPM.

    Args:
        ticker: Código Yahoo Finance. Para ações brasileiras, use PETR4.SA, VALE3.SA etc.
        period: Janela histórica: 6mo, 1y, 2y ou 5y. Padrão 2y.
    """
    return _json(analyze_asset(ticker, period))


@tool
def otimizar_carteira_markowitz(tickers: str, period: str = "2y") -> str:
    """Otimiza carteira long-only via Markowitz e retorna carteira tangente, mínima variância e fronteira eficiente.

    Args:
        tickers: Lista de 2 a 8 tickers separados por vírgula, por exemplo PETR4.SA,VALE3.SA,ITUB4.SA.
        period: Janela histórica: 6mo, 1y, 2y ou 5y. Padrão 2y.
    """
    return _json(optimize_portfolio(tickers, period))


@tool
def calcular_cml(tickers: str, period: str = "2y") -> str:
    """Calcula a carteira tangente e os pontos da Linha do Mercado de Capitais (CML).

    Args:
        tickers: Lista de 2 a 8 tickers separados por vírgula.
        period: Janela histórica: 6mo, 1y, 2y ou 5y. Padrão 2y.
    """
    return _json(calculate_cml(tickers, period))


@tool
def calcular_capm_beta(tickers: str, period: str = "2y") -> str:
    """Calcula Beta versus IBOVESPA, retorno esperado CAPM e a Linha do Mercado de Títulos (SML).

    Args:
        tickers: Um ou mais tickers separados por vírgula.
        period: Janela histórica: 6mo, 1y, 2y ou 5y. Padrão 2y.
    """
    return _json(calculate_capm(tickers, period))


model_name = os.getenv("OPENROUTER_MODEL", "~deepseek/deepseek-v4-flash-latest")
api_key = os.getenv("OPENROUTER_API_KEY")
if not api_key:
    # Importing this module via CLI needs .env to be loaded by LangGraph API;
    # make the error explicit rather than failing later in the first model call.
    raise RuntimeError("OPENROUTER_API_KEY não definida. Configure a variável no ambiente/.env.")

model = ChatOpenAI(
    model=model_name,
    api_key=api_key,
    base_url="https://openrouter.ai/api/v1",
    temperature=0,
    timeout=90,
    max_retries=2,
)

agent = create_agent(
    model=model,
    tools=[consultar_acao, otimizar_carteira_markowitz, calcular_cml, calcular_capm_beta],
    system_prompt=(
        "Você é a InvestIA, uma assistente educacional sobre Engenharia Econômica e Finanças. "
        "Use as ferramentas Python para todos os cálculos quantitativos; nunca invente cotações, "
        "pesos, betas ou taxas. Se o usuário pedir análise de um ativo, consulte a tool apropriada. "
        "Explique premissas, janela histórica, data dos dados, benchmark IBOVESPA (^BVSP) e meta Selic "
        "do Banco Central (proxy de taxa livre de risco). Diferencie CML (retorno versus volatilidade) "
        "de SML (retorno versus Beta). Não apresente resultado como previsão garantida nem recomende "
        "compra/venda; descreva como análise educacional, com limitações. Se a ferramenta falhar, "
        "explique a indisponibilidade e não preencha lacunas com valores inventados. Responda em português, "
        "com explicações objetivas e definições simples antes do detalhe técnico."
    ),
)
