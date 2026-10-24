import numpy as np
import pandas as pd
import pytest

from backend.finance import (
    _optimize_weights,
    _portfolio_stats,
    annualized_mean,
    annualized_volatility,
    estimate_beta,
    normalize_ticker,
    parse_tickers,
)


def test_normalize_brazilian_ticker():
    assert normalize_ticker("petr4") == "PETR4.SA"
    assert normalize_ticker("PETR4.SA") == "PETR4.SA"
    assert normalize_ticker("^BVSP") == "^BVSP"


def test_parse_tickers_rejects_market_proxy_as_asset():
    with pytest.raises(ValueError):
        parse_tickers("PETR4.SA,^BVSP", min_count=2)


def test_annualization_conventions():
    returns = pd.Series([0.001] * 252)
    assert annualized_mean(returns) == pytest.approx(0.252)
    assert annualized_volatility(returns) == pytest.approx(0.0, abs=1e-10)


def test_estimate_beta_on_synthetic_data():
    rng = np.random.default_rng(42)
    market = pd.Series(rng.normal(0.0003, 0.01, 500))
    asset = pd.Series(0.0001 + 1.5 * market + rng.normal(0, 0.002, 500))
    beta = estimate_beta(asset, market)
    assert beta == pytest.approx(1.5, abs=0.06)


def test_sharpe_optimizer_respects_long_only_constraints():
    means = np.array([0.12, 0.08, 0.10])
    covariance = np.array([
        [0.04, 0.01, 0.015],
        [0.01, 0.025, 0.008],
        [0.015, 0.008, 0.03],
    ])
    weights = _optimize_weights(means, covariance, 0.05, objective="sharpe")
    assert weights.sum() == pytest.approx(1.0, abs=1e-6)
    assert np.all(weights >= -1e-8)
    assert np.all(weights <= 1.0 + 1e-8)
    stats = _portfolio_stats(weights, means, covariance, 0.05)
    assert stats["volatility"] > 0
    assert np.isfinite(stats["sharpe"])
