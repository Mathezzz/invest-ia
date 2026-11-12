import type { ReactNode } from "react";
import {
  Bar, BarChart, CartesianGrid, Cell, Legend, Line, LineChart, ReferenceDot,
  ResponsiveContainer, Tooltip, XAxis, YAxis,
} from "recharts";

type Props = { name: string; args?: unknown; result?: unknown };
type AnyData = Record<string, any>;

function parseToolResult(value: unknown): AnyData | null {
  let candidate: unknown = value;
  if (candidate && typeof candidate === "object" && "content" in candidate) {
    candidate = (candidate as { content: unknown }).content;
  }
  if (Array.isArray(candidate)) {
    candidate = candidate.map((part) => part && typeof part === "object" && "text" in part ? String((part as { text: unknown }).text) : "").join("");
  }
  if (typeof candidate === "string") {
    try { candidate = JSON.parse(candidate); } catch { return null; }
  }
  return candidate && typeof candidate === "object" ? candidate as AnyData : null;
}

const percent = (value: unknown) => typeof value === "number" && Number.isFinite(value) ? `${value.toLocaleString("pt-BR", { maximumFractionDigits: 2 })}%` : "—";
const number = (value: unknown, digits = 2) => typeof value === "number" && Number.isFinite(value) ? value.toLocaleString("pt-BR", { maximumFractionDigits: digits }) : "—";

function Metric({ label, value, tone = "neutral", detail }: { label: string; value: string; tone?: string; detail?: string }) {
  return (
    <div className={`metric-card tone-${tone}`}>
      <span>{label}</span>
      <strong>{value}</strong>
      {detail && <small>{detail}</small>}
    </div>
  );
}

function ChartFrame({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="chart-frame">
      <div className="chart-title">
        <strong>{title}</strong>
        <small>{subtitle}</small>
      </div>
      <div className="chart-canvas">{children}</div>
    </div>
  );
}

/* Paleta de gráficos alinhada ao design system Automaclube */
const CHART_COLORS = {
  frontier: "#739BF2",
  cml: "#4CC9BF",
  tangent: "#F5A524",
  minvar: "#FF7B83",
  sml: "#4CC9BF",
};

function frontierCmlRows(frontier: AnyData, cml: AnyData): AnyData[] {
  const rows: AnyData[] = [];
  (Array.isArray(frontier) ? frontier : []).forEach((point: AnyData) => rows.push({ risk_pct: point.risk_pct, return_pct: point.return_pct }));
  (Array.isArray(cml) ? cml : []).forEach((point: AnyData) => rows.push({ risk_pct: point.risk_pct, cml_return_pct: point.return_pct }));
  return rows.sort((a: AnyData, b: AnyData) => a.risk_pct - b.risk_pct);
}

function FrontierCmlChart({ frontier, cml, tangent, minvar }: { frontier: AnyData; cml: AnyData; tangent: AnyData; minvar: AnyData }) {
  const data = frontierCmlRows(frontier, cml);
  return (
    <ResponsiveContainer width="100%" height="100%">
      <LineChart data={data} margin={{ top: 14, right: 15, left: 0, bottom: 6 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#24394F" />
        <XAxis
          dataKey="risk_pct"
          type="number"
          domain={[0, "dataMax"]}
          tick={{ fill: "#9FB0BF", fontSize: 10, fontFamily: "JetBrains Mono" }}
          tickFormatter={(value: number) => `${number(value)}%`}
          label={{ value: "Risco a.a.", position: "insideBottom", offset: -2, fill: "#9FB0BF", fontSize: 10, fontFamily: "JetBrains Mono" }}
        />
        <YAxis
          tick={{ fill: "#9FB0BF", fontSize: 10, fontFamily: "JetBrains Mono" }}
          tickFormatter={(value: number) => `${number(value)}%`}
        />
        <Tooltip
          formatter={(value, name) => [percent(Number(value)), String(name)]}
          contentStyle={{ background: "#0E1E30", border: "1px solid #24394F", borderRadius: 8, color: "#F4F6F3" }}
          labelStyle={{ color: "#F4F6F3", fontSize: 11, fontFamily: "Bricolage Grotesque" }}
          itemStyle={{ color: "#F4F6F3", fontSize: 11, fontFamily: "JetBrains Mono" }}
        />
        <Legend wrapperStyle={{ fontSize: 11, color: "#9FB0BF", fontFamily: "Instrument Sans" }} />
        <Line type="monotone" dataKey="return_pct" name="Fronteira eficiente" stroke={CHART_COLORS.frontier} strokeWidth={2} dot={{ r: 2, fill: CHART_COLORS.frontier }} connectNulls />
        <Line type="linear" dataKey="cml_return_pct" name="CML" stroke={CHART_COLORS.cml} strokeWidth={2.5} dot={false} connectNulls />
        {minvar && typeof minvar.volatility_pct === "number" && (
          <ReferenceDot x={minvar.volatility_pct} y={minvar.expected_return_pct} r={5} fill={CHART_COLORS.minvar} stroke="#0B1826" strokeWidth={1.5} label={{ value: "MV", position: "top", fill: "#9FB0BF", fontSize: 10, fontFamily: "JetBrains Mono" }} />
        )}
        {tangent && typeof tangent.volatility_pct === "number" && (
          <ReferenceDot x={tangent.volatility_pct} y={tangent.expected_return_pct} r={6} fill={CHART_COLORS.tangent} stroke="#0B1826" strokeWidth={1.5} label={{ value: "T", position: "top", fill: "#F5A524", fontSize: 10, fontFamily: "JetBrains Mono" }} />
        )}
      </LineChart>
    </ResponsiveContainer>
  );
}

function renderAsset(data: AnyData) {
  return (
    <>
      <div className="metric-grid">
        <Metric label="Último preço" value={`R$ ${number(data.last_price)}`} detail={data.ticker} />
        <Metric label="Retorno histórico a.a." value={percent(data.historical_return_annual_pct)} tone={data.historical_return_annual_pct >= 0 ? "positive" : "negative"} />
        <Metric label="Volatilidade a.a." value={percent(data.annual_volatility_pct)} />
        <Metric label="Índice Sharpe" value={number(data.sharpe_ratio, 3)} tone={data.sharpe_ratio >= 0 ? "positive" : "negative"} />
        <Metric label="Beta vs IBOV" value={number(data.beta, 3)} />
        <Metric label="CAPM esperado a.a." value={percent(data.capm_expected_return_pct)} tone={data.capm_expected_return_pct >= 0 ? "positive" : "negative"} />
      </div>
      <p className="method-note">{data.method_note}</p>
    </>
  );
}

function renderOptimization(data: AnyData) {
  const tangent = data.tangent_portfolio ?? {};
  const minvar = data.minimum_variance_portfolio ?? {};
  const weights: AnyData[] = Object.entries((tangent.weights ?? {}) as Record<string, number>).map(([ticker, weight]) => ({
    ticker,
    weight: Number((weight * 100).toFixed(2)),
  }));

  return (
    <>
      <div className="metric-grid">
        <Metric label="Retorno da carteira tangente" value={percent(tangent.expected_return_pct)} tone={tangent.expected_return_pct >= 0 ? "positive" : "negative"} />
        <Metric label="Risco (volatilidade a.a.)" value={percent(tangent.volatility_pct)} />
        <Metric label="Índice de Sharpe" value={number(tangent.sharpe_ratio, 3)} tone="positive" />
        <Metric label="Ativo sem risco (Selic)" value={percent(data.selic_annual_pct)} />
      </div>

      <ChartFrame title="Alocação da Carteira Tangente (Maior Sharpe)" subtitle="Pesos percentuais ótimos calculados pelo modelo de Markowitz com restrição long-only.">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={weights} layout="vertical" margin={{ top: 8, right: 20, left: 10, bottom: 6 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#24394F" horizontal={false} />
            <XAxis type="number" domain={[0, 100]} tick={{ fill: "#9FB0BF", fontSize: 10, fontFamily: "JetBrains Mono" }} tickFormatter={(v) => `${v}%`} />
            <YAxis dataKey="ticker" type="category" width={85} tick={{ fill: "#F4F6F3", fontSize: 11, fontFamily: "JetBrains Mono" }} />
            <Tooltip
              formatter={(v) => [`${number(v)}%`, "Peso na Carteira"]}
              contentStyle={{ background: "#0E1E30", border: "1px solid #24394F", borderRadius: 8, color: "#F4F6F3" }}
              itemStyle={{ fontFamily: "JetBrains Mono" }}
            />
            <Bar dataKey="weight" radius={[0, 4, 4, 0]}>
              {weights.map((_, i) => (
                <Cell key={i} fill={i % 2 === 0 ? "#4CC9BF" : "#739BF2"} />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </ChartFrame>

      {Array.isArray(data.efficient_frontier) && data.efficient_frontier.length > 0 && (
        <ChartFrame title="Fronteira Eficiente e CML" subtitle="Curva de variância média e a Capital Market Line tangente à carteira ótima.">
          <FrontierCmlChart frontier={data.efficient_frontier} cml={data.cml} tangent={tangent} minvar={minvar} />
        </ChartFrame>
      )}

      <div className="secondary-metric">
        <strong>Carteira de variância mínima</strong>
        <span>Retorno {percent(minvar.expected_return_pct)} · Risco {percent(minvar.volatility_pct)} · Sharpe {number(minvar.sharpe_ratio, 3)}</span>
      </div>
      <p className="method-note">{data.method_note}</p>
    </>
  );
}

function renderCml(data: AnyData) {
  const tangent = data.tangent_portfolio ?? {};
  return (
    <>
      <div className="metric-grid">
        <Metric label="Retorno da tangente" value={percent(tangent.expected_return_pct)} tone={tangent.expected_return_pct >= 0 ? "positive" : "negative"} />
        <Metric label="Risco da tangente" value={percent(tangent.volatility_pct)} />
        <Metric label="Sharpe da tangente" value={number(tangent.sharpe_ratio, 3)} tone="positive" />
        <Metric label="Taxa livre de risco" value={percent(data.selic_annual_pct)} />
      </div>

      {Array.isArray(data.cml) && (
        <ChartFrame title="Linha do Mercado de Capitais (CML)" subtitle="Reta da CML tangente à fronteira eficiente no ponto de máximo Sharpe (T).">
          <FrontierCmlChart frontier={data.efficient_frontier} cml={data.cml} tangent={tangent} minvar={data.minimum_variance_portfolio ?? {}} />
        </ChartFrame>
      )}

      <p className="method-note">{data.method_note}</p>
    </>
  );
}

function renderCapm(data: AnyData) {
  const assets = Array.isArray(data.assets) ? data.assets : [];
  return (
    <>
      <div className="metric-grid">
        <Metric label="Retorno IBOVESPA a.a." value={percent(data.market_return_annual_pct)} />
        <Metric label="Meta Selic a.a." value={percent(data.selic_annual_pct)} />
        <Metric label="Ativos analisados" value={String(assets.length)} />
      </div>

      <div className="asset-beta-list">
        {assets.map((asset: AnyData) => (
          <div className="beta-row" key={asset.ticker}>
            <div>
              <strong>{asset.ticker}</strong>
              <small>Volatilidade {percent(asset.annual_volatility_pct)}</small>
            </div>
            <div>
              <small>Beta (IBOV)</small>
              <strong>{number(asset.beta, 3)}</strong>
            </div>
            <div>
              <small>Retorno CAPM Esperado</small>
              <strong className={asset.capm_expected_return_pct >= 0 ? "positive-text" : "negative-text"}>
                {percent(asset.capm_expected_return_pct)}
              </strong>
            </div>
          </div>
        ))}
      </div>

      {Array.isArray(data.sml) && (
        <ChartFrame title="Linha do Mercado de Títulos (SML)" subtitle="Retorno esperado pelo CAPM como função do risco sistemático (Beta).">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data.sml} margin={{ top: 8, right: 15, left: 0, bottom: 6 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#24394F" />
              <XAxis dataKey="beta" type="number" tick={{ fill: "#9FB0BF", fontSize: 10, fontFamily: "JetBrains Mono" }} />
              <YAxis tick={{ fill: "#9FB0BF", fontSize: 10, fontFamily: "JetBrains Mono" }} tickFormatter={(v) => `${number(v)}%`} />
              <Tooltip
                formatter={(v) => [percent(Number(v)), "Retorno esperado"]}
                contentStyle={{ background: "#0E1E30", border: "1px solid #24394F", borderRadius: 8, color: "#F4F6F3" }}
                itemStyle={{ fontFamily: "JetBrains Mono" }}
              />
              <Line type="monotone" dataKey="expected_return_pct" name="SML / CAPM" stroke={CHART_COLORS.sml} strokeWidth={2.5} dot={false} />
            </LineChart>
          </ResponsiveContainer>
        </ChartFrame>
      )}

      <p className="method-note">{data.method_note}</p>
    </>
  );
}

export function ToolResultView({ name, args, result }: Props) {
  const data = parseToolResult(result);
  if (data?.error) {
    return (
      <div className="tool-pending">
        <strong>{name.replaceAll("_", " ")}</strong>
        <span>{String(data.error)}</span>
      </div>
    );
  }
  if (!data) {
    return (
      <div className="tool-pending">
        <strong>{name.replaceAll("_", " ")}</strong>
        <span>{result ? "Resultado recebido em formato não visualizável." : "Ferramenta em execução…"}</span>
      </div>
    );
  }

  const titles: Record<string, string> = {
    consultar_acao: "Análise do Ativo",
    otimizar_carteira_markowitz: "Otimização de Markowitz",
    calcular_cml: "Carteira Tangente e CML",
    calcular_capm_beta: "CAPM e Sensibilidade Beta",
  };

  const title = titles[name] ?? name.replaceAll("_", " ");

  return (
    <article className="tool-result-card">
      <div className="tool-result-head">
        <div>
          <span className="eyebrow">MODELO QUANTITATIVO</span>
          <h4>{title}</h4>
        </div>
        <span className="source-pill">{data.last_market_date ?? data.period ?? "Dados de Mercado"}</span>
      </div>
      {name === "consultar_acao" && renderAsset(data)}
      {name === "otimizar_carteira_markowitz" && renderOptimization(data)}
      {name === "calcular_cml" && renderCml(data)}
      {name === "calcular_capm_beta" && renderCapm(data)}
    </article>
  );
}
