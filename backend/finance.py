"""Market data adapters and deterministic finance calculations for InvestIA."""
from __future__ import annotations

from datetime import date, datetime, timedelta
from typing import Any

import numpy as np
import pandas as pd
import requests
from scipy.optimize import minimize

TRADING_DAYS = 252
MARKET_TICKER = "^BVSP"
SELIC_SERIES = 432
BCB_SGS_URL = "https://api.bcb.gov.br/dados/serie/bcdata.sgs.{series}/dados"


def normalize_ticker(ticker: str) -> str:
    """Padroniza o ticker para consulta no Yahoo Finance.

    Códigos brasileiros sem sufixo recebem ``.SA`` (por exemplo, ``VALE3``
    vira ``VALE3.SA``). Índices iniciados por ``^`` e tickers que já possuem
    sufixo são mantidos. Espaços externos são removidos e o código vira
    maiúsculo.
    """
    clean = ticker.strip().upper()
    if not clean:
        raise ValueError("Informe um ticker não vazio.")
    if clean.startswith("^") or "." in clean:
        return clean
    return f"{clean}.SA"


def parse_tickers(tickers: str | list[str], min_count: int = 1, max_count: int = 8) -> list[str]:
    """Converte a entrada em uma lista validada de tickers únicos.

    Uma string pode conter tickers separados por vírgula. Cada código é
    normalizado por :func:`normalize_ticker`, duplicatas são removidas sem
    alterar a ordem e a quantidade deve respeitar ``min_count`` e
    ``max_count``. O IBOVESPA é reservado como benchmark, não como ativo.
    """
    values = tickers.split(",") if isinstance(tickers, str) else tickers
    normalized = list(dict.fromkeys(normalize_ticker(x) for x in values if x.strip()))
    if not min_count <= len(normalized) <= max_count:
        raise ValueError(f"Informe entre {min_count} e {max_count} tickers distintos.")
    if MARKET_TICKER in normalized:
        raise ValueError(f"{MARKET_TICKER} é reservado ao benchmark IBOVESPA e não deve entrar como ativo da carteira.")
    return normalized


def _period_start(period: str) -> date:
    """Retorna a data inicial aproximada de uma janela suportada.

    A função também valida o nome do período antes de uma consulta externa.
    A janela é expressa em dias corridos; os dados retornados dependem dos
    pregões disponíveis no provedor.
    """
    days_by_period = {"6mo": 183, "1y": 365, "2y": 730, "5y": 1825}
    if period not in days_by_period:
        raise ValueError("Período inválido. Use um destes: 6mo, 1y, 2y ou 5y.")
    return date.today() - timedelta(days=days_by_period[period])


def fetch_prices(tickers: list[str], period: str = "2y") -> pd.DataFrame:
    """Busca preços diários ajustados dos ativos e do IBOVESPA.

    Solicita ao Yahoo Finance o fechamento ajustado (`auto_adjust=True`) na
    janela informada, normaliza datas e valores, ordena a série e verifica se
    todos os símbolos solicitados têm dados. O IBOVESPA é incluído para
    análises que usam o mercado como referência.
    """
    if not tickers:
        raise ValueError("Nenhum ticker foi informado.")
    _period_start(period)  # Validate requested period before making external calls.
    requested = list(dict.fromkeys([*tickers, MARKET_TICKER]))
    try:
        import yfinance as yf

        raw = yf.download(
            requested,
            period=period,
            interval="1d",
            auto_adjust=True,
            progress=False,
            threads=True,
            group_by="column",
        )
    except Exception as exc:  # noqa: BLE001 - convert third-party errors to a domain-level error.
        raise RuntimeError(f"Falha consultando Yahoo Finance: {exc}") from exc
    if raw is None or raw.empty:
        raise RuntimeError("Yahoo Finance não retornou preços para a janela solicitada.")

    if isinstance(raw.columns, pd.MultiIndex):
        if "Close" not in raw.columns.get_level_values(0):
            raise RuntimeError("Resposta do Yahoo Finance sem coluna de fechamento.")
        close = raw["Close"].copy()
    else:
        # Defensive fallback for a provider response with flat columns.
        if "Close" not in raw.columns:
            raise RuntimeError("Resposta do Yahoo Finance sem coluna de fechamento.")
        close = raw[["Close"]].copy()
        if len(requested) == 1:
            close.columns = requested
        else:
            raise RuntimeError("Resposta sem identificação dos tickers solicitados.")

    if isinstance(close, pd.Series):
        close = close.to_frame(name=requested[0])
    close.index = pd.to_datetime(close.index).tz_localize(None)
    close = close.sort_index().apply(pd.to_numeric, errors="coerce")
    # Only keep columns that actually came back, then validate required symbols.
    missing = [ticker for ticker in requested if ticker not in close.columns or close[ticker].dropna().empty]
    if missing:
        raise RuntimeError(f"Sem histórico de preços suficiente para: {', '.join(missing)}.")
    close = close[requested].dropna(how="all")
    return close


def fetch_selic(start: date, end: date) -> pd.Series:
    """Busca a meta Selic diária (% ao ano) na série SGS 432 do Banco Central.

    Converte os valores percentuais recebidos para frações decimais
    (por exemplo, 13,75% vira 0,1375), descarta observações inválidas,
    ordena por data e mantém a última observação quando há datas duplicadas.
    """
    url = BCB_SGS_URL.format(series=SELIC_SERIES)
    params = {
        "formato": "json",
        "dataInicial": start.strftime("%d/%m/%Y"),
        "dataFinal": end.strftime("%d/%m/%Y"),
    }
    try:
        response = requests.get(url, params=params, timeout=20)
        response.raise_for_status()
        rows = response.json()
    except Exception as exc:  # noqa: BLE001
        raise RuntimeError(f"Falha consultando a série Selic do Banco Central: {exc}") from exc
    if not isinstance(rows, list) or not rows:
        raise RuntimeError("O Banco Central não retornou dados da meta Selic para o período.")
    frame = pd.DataFrame(rows)
    frame["date"] = pd.to_datetime(frame["data"], format="%d/%m/%Y", errors="coerce")
    frame["rate"] = pd.to_numeric(frame["valor"], errors="coerce") / 100.0
    frame = frame.dropna(subset=["date", "rate"]).sort_values("date")
    frame = frame[frame["date"].dt.date <= end]
    if frame.empty:
        raise RuntimeError("Não há uma observação válida de Selic na janela consultada.")
    result = pd.Series(frame["rate"].to_numpy(), index=frame["date"], name="selic_annual")
    return result[~result.index.duplicated(keep="last")].sort_index()


def _align_rf(dates: pd.DatetimeIndex) -> tuple[pd.Series, float, str]:
    """Alinha a Selic anual aos pregões e calcula a referência mais recente.

    Para cada data de pregão, usa a última taxa Selic conhecida (`ffill`);
    preenche eventual início sem taxa com a primeira observação disponível
    (`bfill`). Também retorna a última Selic publicada e sua data. A série
    retornada aqui ainda é anual; a conversão para taxa diária ocorre em
    :func:`_returns_for`.
    """
    if len(dates) < 2:
        raise ValueError("A série de retornos tem observações insuficientes.")
    start = (dates.min().date() - timedelta(days=10))
    end = min(dates.max().date(), date.today())
    selic = fetch_selic(start, end)
    aligned = selic.reindex(dates, method="ffill").bfill()
    if aligned.isna().any():
        raise RuntimeError("Não foi possível alinhar a série Selic com os pregões.")
    valid = selic[selic.index.date <= date.today()]
    latest_rate = float(valid.iloc[-1])
    latest_date = valid.index[-1].strftime("%Y-%m-%d")
    return aligned, latest_rate, latest_date


def annualized_mean(daily_returns: pd.Series | np.ndarray) -> float:
    """Anualiza aritmeticamente a média de retornos diários.

    Calcula ``média(retornos diários) * 252`` e retorna uma fração decimal.
    É a convenção linear usada pelo projeto, não retorno composto
    (``(1 + média diária) ** 252 - 1``). Por exemplo, uma média diária de
    0,1% resulta em 25,2% ao ano.
    """
    return float(np.mean(daily_returns) * TRADING_DAYS)


def annualized_volatility(daily_returns: pd.Series | np.ndarray) -> float:
    """Anualiza o desvio padrão amostral dos retornos diários.

    Usa desvio padrão amostral (``ddof=1``) e calcula
    ``desvio_diário * sqrt(252)``. O resultado é uma fração decimal ao ano.
    Isso corresponde a anualizar a variância diária multiplicando-a por 252
    e depois tirar a raiz quadrada.
    """
    return float(np.std(daily_returns, ddof=1) * np.sqrt(TRADING_DAYS))


def estimate_beta(asset_returns: pd.Series, market_returns: pd.Series, rf_daily: pd.Series | None = None) -> float:
    """Estima o Beta CAPM do ativo em relação ao retorno do mercado.

    Primeiro alinha ativo e mercado pelas datas e remove observações
    incompletas. Se ``rf_daily`` for fornecida, subtrai a taxa livre de risco
    diária de ambas as séries. Então calcula
    ``cov(retorno_excedente_ativo, retorno_excedente_mercado) /
    var(retorno_excedente_mercado)`` com estimadores amostrais. Exige pelo
    menos 60 observações alinhadas. Beta mede sensibilidade ao mercado, não
    volatilidade total.
    """
    aligned = pd.concat([asset_returns.rename("asset"), market_returns.rename("market")], axis=1).dropna()
    if rf_daily is not None:
        aligned = aligned.join(rf_daily.rename("rf"), how="inner").dropna()
        aligned["asset"] = aligned["asset"] - aligned["rf"]
        aligned["market"] = aligned["market"] - aligned["rf"]
    if len(aligned) < 60:
        raise ValueError("São necessárias pelo menos 60 observações alinhadas para estimar Beta.")
    variance = float(aligned["market"].var(ddof=1))
    if not np.isfinite(variance) or variance < 1e-12:
        raise ValueError("Variância do retorno de mercado muito baixa para estimar Beta.")
    beta = float(aligned["asset"].cov(aligned["market"]) / variance)
    if not np.isfinite(beta):
        raise ValueError("Não foi possível estimar um Beta válido.")
    return beta


def _returns_for(tickers: list[str], period: str) -> tuple[pd.DataFrame, pd.DataFrame, pd.Series, float, str, pd.DataFrame]:
    """Monta as séries de preços, retornos diários e taxa livre de risco.

    Os retornos simples são calculados como ``preço_t / preço_(t-1) - 1``.
    Linhas sem retorno válido para todos os símbolos são removidas; são
    exigidas ao menos 60 observações. A Selic anual alinhada a cada pregão é
    convertida para taxa diária equivalente por
    ``(1 + Selic_anual) ** (1 / 252) - 1``.

    Retorna preços, retornos, Selic diária, Selic anual mais recente, data de
    referência e a mesma tabela de retornos (mantida na tupla por
    compatibilidade).
    """
    prices = fetch_prices(tickers, period)
    returns = prices.pct_change().replace([np.inf, -np.inf], np.nan).dropna(how="any")
    if len(returns) < 60:
        raise ValueError(f"Histórico insuficiente: apenas {len(returns)} retornos diários alinhados; mínimo de 60.")
    rf_annual_by_date, rf_latest, rf_date = _align_rf(returns.index)
    rf_daily = (1.0 + rf_annual_by_date).pow(1.0 / TRADING_DAYS) - 1.0
    return prices, returns, rf_daily, rf_latest, rf_date, returns


def analyze_asset(ticker: str, period: str = "2y") -> dict[str, Any]:
    """Calcula métricas históricas e CAPM para um ativo.

    Obtém retornos diários do ativo e do IBOVESPA na mesma janela. O retorno
    histórico e o do mercado são médias diárias multiplicadas por 252; o
    risco é o desvio padrão amostral diário multiplicado por ``sqrt(252)``.
    Estima Beta usando retornos excedentes à Selic diária e calcula o retorno
    CAPM como ``Selic_anual + Beta * (retorno_mercado_anual - Selic_anual)``.
    O alfa informado é retorno histórico anualizado menos retorno CAPM.

    Percentuais de retorno e risco na resposta são anuais; Beta e preços não
    são percentuais. A série de preços retornada contém até 252 observações
    recentes.
    """
    ticker = normalize_ticker(ticker)
    prices, returns, rf_daily, rf_latest, rf_date, _ = _returns_for([ticker], period)
    asset = returns[ticker].dropna()
    market = returns[MARKET_TICKER].dropna()
    aligned = pd.concat([asset.rename("asset"), market.rename("market"), rf_daily.rename("rf")], axis=1).dropna()
    beta = estimate_beta(aligned["asset"], aligned["market"], aligned["rf"])
    market_return = annualized_mean(aligned["market"])
    historical_return = annualized_mean(aligned["asset"])
    volatility = annualized_volatility(aligned["asset"])
    capm_return = rf_latest + beta * (market_return - rf_latest)
    price_series = prices[ticker].dropna().tail(252)
    return {
        "tool": "consultar_acao",
        "ticker": ticker,
        "period": period,
        "source": "Yahoo Finance (yfinance) + Banco Central do Brasil (SGS série 432)",
        "market_proxy": MARKET_TICKER,
        "last_market_date": returns.index[-1].strftime("%Y-%m-%d"),
        "selic_reference_date": rf_date,
        "selic_annual_pct": round(rf_latest * 100, 4),
        "last_price": round(float(prices[ticker].dropna().iloc[-1]), 4),
        "historical_return_annual_pct": round(historical_return * 100, 4),
        "annual_volatility_pct": round(volatility * 100, 4),
        "beta": round(beta, 5),
        "market_return_annual_pct": round(market_return * 100, 4),
        "capm_expected_return_pct": round(capm_return * 100, 4),
        "alpha_annualized_pct": round((historical_return - capm_return) * 100, 4),
        "observations": int(len(aligned)),
        "price_history": [
            {"date": idx.strftime("%Y-%m-%d"), "price": round(float(value), 4)}
            for idx, value in price_series.items()
        ],
    }


def _portfolio_stats(weights: np.ndarray, mean_returns: np.ndarray, covariance: np.ndarray, rf: float) -> dict[str, float]:
    """Calcula retorno, risco e Sharpe de uma carteira para pesos dados.

    ``mean_returns`` contém retornos esperados e ``covariance`` a matriz de
    covariância na mesma unidade e frequência. O retorno é ``w @ médias``.
    A variância é ``w @ covariância @ w``; para dois ativos, equivale a
    ``w1²*var1 + w2²*var2 + 2*w1*w2*cov12``. O risco é a raiz quadrada dessa
    variância. Assim, na planilha, devem ser usadas as variâncias (como
    VAR.P/VAR.S conforme a convenção adotada), não as médias, nos termos
    quadráticos.

    Sharpe é ``(retorno - rf) / risco``. A taxa livre de risco precisa estar
    na mesma frequência do retorno e do risco. Para evitar raiz de um
    resíduo numérico negativo, a variância é limitada inferiormente a zero.
    """
    expected_return = float(weights @ mean_returns)
    variance = float(weights @ covariance @ weights)
    volatility = float(np.sqrt(max(variance, 0.0)))
    sharpe = float((expected_return - rf) / volatility) if volatility > 1e-12 else 0.0
    return {"expected_return": expected_return, "volatility": volatility, "sharpe": sharpe}


def _optimize_weights(mean_returns: np.ndarray, covariance: np.ndarray, rf: float, objective: str = "sharpe", target_return: float | None = None) -> np.ndarray:
    """Encontra pesos long-only que minimizam risco ou maximizam Sharpe.

    Começa com pesos iguais e usa SLSQP, impondo que todos os pesos fiquem
    entre 0 e 1 e somem 1 (sem venda a descoberto). Se ``target_return`` for
    informado, também exige ``pesos @ mean_returns == target_return``.
    ``objective="variance"`` minimiza a variância da carteira; o padrão,
    ``"sharpe"``, maximiza o índice de Sharpe, isto é, minimiza seu negativo.
    ``mean_returns``, ``covariance`` e ``rf`` devem usar a mesma escala
    temporal. Erro de convergência é reportado como RuntimeError.
    """
    n = len(mean_returns)
    x0 = np.repeat(1.0 / n, n)
    constraints: list[dict[str, Any]] = [{"type": "eq", "fun": lambda w: float(np.sum(w) - 1.0)}]
    if target_return is not None:
        constraints.append({"type": "eq", "fun": lambda w, target=target_return: float(w @ mean_returns - target)})

    def loss(weights: np.ndarray) -> float:
        stats = _portfolio_stats(weights, mean_returns, covariance, rf)
        if objective == "variance":
            return stats["volatility"] ** 2
        if stats["volatility"] < 1e-10:
            return 1e6
        return -stats["sharpe"]

    result = minimize(
        loss, x0, method="SLSQP", bounds=[(0.0, 1.0)] * n,
        constraints=constraints, options={"maxiter": 500, "ftol": 1e-10},
    )
    if not result.success or not np.isfinite(result.x).all():
        raise RuntimeError(f"O otimizador não convergiu: {result.message}")
    weights = np.clip(result.x, 0.0, 1.0)
    weights /= weights.sum()
    return weights


def _cml_points(tangent_stats: dict[str, float], rf: float, frontier_risks: list[float], n: int = 25) -> tuple[list[dict[str, float]], float]:
    """Gera pontos da Linha do Mercado de Capitais (CML).

    A inclinação é o Sharpe da carteira tangente:
    ``(retorno_tangente - rf) / risco_tangente``. Para cada risco ``sigma``,
    calcula ``E[R] = rf + inclinação * sigma``. ``rf``, retorno e risco
    precisam estar na mesma escala temporal. Retorna pontos em porcentagem
    e a inclinação em fração decimal por unidade de risco.

    A extensão do eixo de risco alcança pelo menos 1,5 vez o risco tangente
    e, se necessário, o maior risco da fronteira recebida.
    """
    ret = float(tangent_stats["expected_return"])
    vol = float(tangent_stats["volatility"])
    if vol <= 1e-10:
        raise ValueError("A volatilidade da carteira tangente é nula; não é possível construir a CML.")
    slope = float((ret - rf) / vol)
    max_risk = float(max(vol * 1.5, *(frontier_risks or [vol])))
    points = [
        {"risk_pct": round(float(x * 100), 5), "return_pct": round(float((rf + slope * x) * 100), 5)}
        for x in np.linspace(0.0, max_risk, n)
    ]
    return points, slope


def optimize_portfolio(tickers: str | list[str], period: str = "2y") -> dict[str, Any]:
    """Calcula carteiras de Markowitz e aproxima a fronteira eficiente.

    Etapas:

    1. Normaliza os ativos, busca preços diários ajustados e calcula retornos
       simples alinhados por data (``preço_t / preço_(t-1) - 1``).
    2. Calcula o retorno médio diário de cada ativo e multiplica por 252.
       Calcula a matriz de covariância amostral diária e multiplica por 252.
       Isso produz médias e covariâncias anuais; o risco resultante também é
       anual. A covariância corresponde ao papel das variâncias e
       covariâncias da planilha, embora o projeto use dados diários e
       estimadores amostrais do Pandas, não os mensais/populacionais do Excel.
    3. Busca a carteira tangente, maximizando Sharpe em relação à Selic
       anual mais recente, e a carteira de mínima variância. Ambas são
       long-only: pesos entre 0% e 100% e soma de 100%.
    4. Amostra 40 retornos-alvo entre o menor e o maior retorno médio anual
       individual. Para cada alvo, minimiza a variância sujeita a esse
       retorno e às restrições de pesos. Pontos em que o otimizador falha
       são omitidos.
    5. Retém o ramo eficiente com retorno pelo menos igual ao da carteira
       de mínima variância e ordena os pontos pelo risco; então calcula a
       CML a partir da carteira tangente.

    Como em uma tabela do Excel, o retorno de uma combinação é ``w @ médias``
    e sua variância é ``w @ covariância @ w``. A busca contínua de pesos
    (com as restrições acima) difere de testar apenas pesos em passos fixos,
    como 10%. Retornos, riscos e Selic na resposta estão em porcentagem
    anual; pesos são frações entre 0 e 1. Os resultados são estimativas
    históricas, não previsões garantidas.
    """
    assets = parse_tickers(tickers, min_count=2, max_count=8)
    prices, returns, _, rf, rf_date, _ = _returns_for(assets, period)
    asset_returns = returns[assets]
    mean_returns = asset_returns.mean().to_numpy(dtype=float) * TRADING_DAYS
    covariance = asset_returns.cov().to_numpy(dtype=float) * TRADING_DAYS
    if not np.isfinite(covariance).all() or np.linalg.matrix_rank(covariance) == 0:
        raise ValueError("Matriz de covariância inválida para otimização.")

    tangent_weights = _optimize_weights(mean_returns, covariance, rf, objective="sharpe")
    minvar_weights = _optimize_weights(mean_returns, covariance, rf, objective="variance")
    tangent_stats = _portfolio_stats(tangent_weights, mean_returns, covariance, rf)
    minvar_stats = _portfolio_stats(minvar_weights, mean_returns, covariance, rf)

    low, high = float(np.min(mean_returns)), float(np.max(mean_returns))
    frontier: list[dict[str, float]] = []
    for target in np.linspace(low, high, 40):
        try:
            weights = _optimize_weights(mean_returns, covariance, rf, objective="variance", target_return=float(target))
            stats = _portfolio_stats(weights, mean_returns, covariance, rf)
            frontier.append({"risk_pct": round(stats["volatility"] * 100, 5), "return_pct": round(stats["expected_return"] * 100, 5)})
        except (RuntimeError, ValueError):
            continue
    # Keep only the efficient branch (from minimum-variance to maximum-return).
    # Plotting the full boundary sorted by risk zigzags because the inefficient
    # branch has near-identical risks with very different returns.
    minvar_return_pct = minvar_stats["expected_return"] * 100
    frontier = sorted(
        (point for point in frontier if point["return_pct"] >= minvar_return_pct),
        key=lambda point: point["risk_pct"],
    )
    cml, cml_slope = _cml_points(tangent_stats, rf, [point["risk_pct"] / 100 for point in frontier])

    return {
        "tool": "otimizar_carteira_markowitz",
        "tickers": assets,
        "period": period,
        "source": "Yahoo Finance (yfinance) + Banco Central do Brasil (SGS série 432)",
        "last_market_date": returns.index[-1].strftime("%Y-%m-%d"),
        "selic_reference_date": rf_date,
        "selic_annual_pct": round(rf * 100, 4),
        "observations": int(len(asset_returns)),
        "tangent_portfolio": {
            "weights": {ticker: round(float(weight), 6) for ticker, weight in zip(assets, tangent_weights)},
            "expected_return_pct": round(tangent_stats["expected_return"] * 100, 4),
            "volatility_pct": round(tangent_stats["volatility"] * 100, 4),
            "sharpe_ratio": round(tangent_stats["sharpe"], 5),
        },
        "minimum_variance_portfolio": {
            "weights": {ticker: round(float(weight), 6) for ticker, weight in zip(assets, minvar_weights)},
            "expected_return_pct": round(minvar_stats["expected_return"] * 100, 4),
            "volatility_pct": round(minvar_stats["volatility"] * 100, 4),
            "sharpe_ratio": round(minvar_stats["sharpe"], 5),
        },
        "efficient_frontier": frontier,
        "cml": cml,
        "cml_slope": cml_slope,
        "correlation_matrix": {
            row: {col: round(float(asset_returns[row].corr(asset_returns[col])), 5) for col in assets}
            for row in assets
        },
    }


def calculate_cml(tickers: str | list[str], period: str = "2y") -> dict[str, Any]:
    """Retorna a CML e os dados da carteira tangente que a define.

    Reutiliza a otimização de Markowitz e expõe a carteira de maior Sharpe,
    a carteira de mínima variância, a fronteira eficiente e os pontos da
    CML. A CML representa combinações da taxa livre de risco com a carteira
    tangente; não é a mesma curva da fronteira de ativos arriscados.
    """
    portfolio = optimize_portfolio(tickers, period)
    tangent = portfolio["tangent_portfolio"]
    return {
        "tool": "calcular_cml",
        "tickers": portfolio["tickers"],
        "period": period,
        "selic_annual_pct": portfolio["selic_annual_pct"],
        "selic_reference_date": portfolio["selic_reference_date"],
        "tangent_portfolio": tangent,
        "minimum_variance_portfolio": portfolio["minimum_variance_portfolio"],
        "efficient_frontier": portfolio["efficient_frontier"],
        "cml": portfolio["cml"],
        "cml_slope": portfolio["cml_slope"],
        "method_note": "A carteira tangente é a carteira de maior Sharpe estimada somente entre os ativos informados; a CML assume aplicação/empréstimo à taxa livre de risco.",
    }


def calculate_capm(tickers: str | list[str], period: str = "2y") -> dict[str, Any]:
    """Calcula Betas CAPM e pontos da Linha do Mercado de Títulos (SML).

    Analisa cada ativo em relação ao IBOVESPA, usando :func:`analyze_asset`.
    Para montar a SML, usa a Selic anual e o retorno histórico anualizado do
    mercado e aplica ``E[R] = rf + Beta * (retorno_mercado - rf)`` em 30
    valores de Beta. A faixa vai do menor entre zero e o menor Beta menos
    0,2 até o maior entre um e o maior Beta mais 0,2.

    A SML relaciona retorno e Beta (risco sistemático), enquanto a CML
    relaciona retorno e volatilidade total. Os valores da SML estão em
    porcentagem anual.
    """
    assets = parse_tickers(tickers, min_count=1, max_count=8)
    analyses = [analyze_asset(ticker, period) for ticker in assets]
    rf = analyses[0]["selic_annual_pct"]
    market_return = analyses[0]["market_return_annual_pct"]
    betas = [float(item["beta"]) for item in analyses]
    beta_min = min(0.0, min(betas) - 0.2)
    beta_max = max(1.0, max(betas) + 0.2)
    sml = []
    for beta in np.linspace(beta_min, beta_max, 30):
        expected = rf + float(beta) * (market_return - rf)
        sml.append({"beta": round(float(beta), 5), "expected_return_pct": round(expected, 5)})
    return {
        "tool": "calcular_capm_beta",
        "tickers": assets,
        "period": period,
        "market_proxy": MARKET_TICKER,
        "selic_annual_pct": rf,
        "selic_reference_date": analyses[0]["selic_reference_date"],
        "market_return_annual_pct": market_return,
        "assets": [
            {
                "ticker": item["ticker"],
                "beta": item["beta"],
                "historical_return_annual_pct": item["historical_return_annual_pct"],
                "capm_expected_return_pct": item["capm_expected_return_pct"],
                "annual_volatility_pct": item["annual_volatility_pct"],
                "observations": item["observations"],
            }
            for item in analyses
        ],
        "sml": sml,
        "method_note": "A SML relaciona retorno esperado a Beta. Ela é distinta da CML, que relaciona retorno esperado à volatilidade total.",
    }
