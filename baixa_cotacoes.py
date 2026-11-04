"""Baixa fechamento mensal (últimos 2 anos) de MGLU3, VALE3 e ITUB4 no Yahoo Finance.

Gera planilha Excel com:
  - colunas: ações
  - linhas: datas (fechamento de cada mês)
  - valores: preço de fechamento ajustado (Adj Close), em BRL
"""

from datetime import date
from pathlib import Path

import pandas as pd
import yfinance as yf

TICKERS = {
    "MGLU3.SA": "Magalu",
    "VALE3.SA": "Vale",
    "ITUB4.SA": "Itaú",
}

SAIDA = Path(__file__).parent / "cotacoes_mensais_magalu_vale_itau.xlsx"


def main() -> None:
    hoje = date.today()
    inicio = hoje.replace(year=hoje.year - 2)

    dados = yf.download(
        list(TICKERS),
        start=inicio.isoformat(),
        interval="1mo",
        auto_adjust=True,  # 'Close' já vem ajustado p/ dividendos & splits
        progress=False,
        group_by="column",
    )

    fechamento = dados["Close"].rename(columns=TICKERS)
    fechamento = fechamento[list(TICKERS.values())]  # ordem: Magalu, Vale, Itaú
    fechamento = fechamento.dropna(how="all").round(2)
    fechamento.index = fechamento.index.tz_localize(None)

    # Última linha: mês corrente (parcial) — marcamos para o usuário saber
    print(f"Período: {fechamento.index.min():%Y-%m} a {fechamento.index.max():%Y-%m}")
    print(f"Linhas: {len(fechamento)}  |  Colunas: {list(fechamento.columns)}")

    with pd.ExcelWriter(SAIDA, engine="openpyxl") as writer:
        fechamento.to_excel(writer, sheet_name="Fechamento Mensal")

        planilha = writer.sheets["Fechamento Mensal"]
        planilha.column_dimensions["A"].width = 14
        for col in ("B", "C", "D"):
            planilha.column_dimensions[col].width = 12

    print(f"Planilha salva em: {SAIDA}")
    print(fechamento.tail())


if __name__ == "__main__":
    main()
