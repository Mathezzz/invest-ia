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
  return <div className={`metric-card tone-${tone}`}><span>{label}</span><strong>{value}</strong>{detail && <small>{detail}</small>}</div>;
}

function ChartFrame({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }) {
  return <div className="chart-frame"><div className="chart-title"><strong>{title}</strong><small>{subtitle}</small></div><div className="chart-canvas">{children}</div></div>;
}

const CHART_COLORS = { frontier: "#739bf2", cml: "#55d6be", tangent: "#f1d78e", minvar: "#e082a8" };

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
        <CartesianGrid strokeDasharray="3 3" stroke="#263747" />
        <XAxis dataKey="risk_pct" type="number" domain={[0, "dataMax"]} tick={{ fill: "#8fa4b7", fontSize: 10 }} tickFormatter={(value: number) => `${number(value)}%`} label={{ value: "Risco a.a.", position: "insideBottom", offset: -2, fill: "#8fa4b7", fontSize: 10 }} />
        <YAxis tick={{ fill: "#8fa4b7", fontSize: 10 }} tickFormatter={(value: number) => `${number(value)}%`} />
        <Tooltip formatter={(value, name) => [percent(Number(value)), String(name)]} contentStyle={{ background: "#0b1924", border: "1px solid #273b4a", borderRadius: 8 }} labelStyle={{ color: "#d7e1e9", fontSize: 11 }} itemStyle={{ color: "#d7e1e9", fontSize: 11 }} />
        <Legend wrapperStyle={{ fontSize: 11, color: "#b9c9d6" }} />
        <Line type="monotone" dataKey="return_pct" name="Fronteira eficiente" stroke={CHART_COLORS.frontier} strokeWidth={2} dot={{ r: 2, fill: CHART_COLORS.frontier }} connectNulls />
        <Line type="linear" dataKey="cml_return_pct" name="CML" stroke={CHART_COLORS.cml} strokeWidth={2.5} dot={false} connectNulls />
        {minvar && typeof minvar.volatility_pct === "number" && <ReferenceDot x={minvar.volatility_pct} y={minvar.expected_return_pct} r={4.5} fill={CHART_COLORS.minvar} stroke="none" label={{ value: "MV", position: "top", fill: "#b9c9d6", fontSize: 9 }} />}
        {tangent && typeof tangent.volatility_pct === "number" && <ReferenceDot x={tangent.volatility_pct} y={tangent.expected_return_pct} r={5} fill={CHART_COLORS.tangent} stroke="none" label={{ value: "T", position: "top", fill: "#b9c9d6", fontSize: 9 }} />}
      </LineChart>
    </ResponsiveContainer>
  );
}

function renderAsset(data: AnyData) {
  return <>
    <div className="metric-grid">
      <Metric label="Último preço" value={number(data.last_price)} detail={data.ticker} />
      <Metric label="Retorno histórico a.a." value={percent(data.historical_return_annual_pct)} tone={data.historical_return_annual_pct >= 0 ? "positive" : "negative"} />
      <Metric label="Volatilidade a.a." value={percent(data.annual_volatility_pct)} />
      <Metric label="Beta vs. IBOV" value={number(data.beta, 3)} />
      <Metric label="Retorno CAPM a.a." value={percent(data.capm_expected_return_pct)} tone={data.capm_expected_return_pct >= 0 ? "positive" : "negative"} />
      <Metric label="Meta Selic a.a." value={percent(data.selic_annual_pct)} detail={`Ref. ${data.selic_reference_date ?? "—"}`} />
    </div>
    {Array.isArray(data.price_history) && data.price_history.length > 0 && <ChartFrame title={`Histórico de ${data.ticker}`} subtitle={`Fechamento ajustado · último pregão ${data.last_market_date}`}>
      <ResponsiveContainer width="100%" height="100%"><LineChart data={data.price_history} margin={{ top: 8, right: 14, left: 0, bottom: 6 }}><CartesianGrid strokeDasharray="3 3" stroke="#263747" /><XAxis dataKey="date" tick={{ fill: "#8fa4b7", fontSize: 10 }} minTickGap={35} /><YAxis tick={{ fill: "#8fa4b7", fontSize: 10 }} domain={["auto", "auto"]} /><Tooltip formatter={(value) => [number(value), "Preço"]} labelStyle={{ color: "#152331" }} /><Line type="monotone" dataKey="price" stroke="#55d6be" strokeWidth={2} dot={false} /></LineChart></ResponsiveContainer>
    </ChartFrame>}
  </>;
}

function renderOptimization(data: AnyData) {
  const tangent = data.tangent_portfolio ?? {};
  const minvar = data.minimum_variance_portfolio ?? {};
  const weights = Object.entries(tangent.weights ?? {}).map(([ticker, weight]) => ({ ticker, weight: Number(weight) * 100 }));
  return <>
    <div className="metric-grid">
      <Metric label="Retorno esperado a.a." value={percent(tangent.expected_return_pct)} tone={tangent.expected_return_pct >= 0 ? "positive" : "negative"} />
      <Metric label="Volatilidade a.a." value={percent(tangent.volatility_pct)} />
      <Metric label="Sharpe" value={number(tangent.sharpe_ratio, 3)} />
      <Metric label="Selic usada" value={percent(data.selic_annual_pct)} detail={`Ref. ${data.selic_reference_date ?? "—"}`} />
    </div>
    <ChartFrame title="Alocação da carteira tangente" subtitle="Pesos calculados para maximizar Sharpe; long-only.">
      <ResponsiveContainer width="100%" height="100%"><BarChart data={weights} layout="vertical" margin={{ top: 8, right: 20, left: 10, bottom: 4 }}><CartesianGrid strokeDasharray="3 3" stroke="#263747" /><XAxis type="number" domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fill: "#8fa4b7", fontSize: 10 }} /><YAxis dataKey="ticker" type="category" width={85} tick={{ fill: "#b9c9d6", fontSize: 11 }} /><Tooltip formatter={(v) => [`${number(v)}%`, "Peso"]} /><Bar dataKey="weight" radius={[0, 4, 4, 0]}>{weights.map((_, i) => <Cell key={i} fill={i % 2 === 0 ? "#55d6be" : "#739bf2"} />)}</Bar></BarChart></ResponsiveContainer>
    </ChartFrame>
    {Array.isArray(data.efficient_frontier) && data.efficient_frontier.length > 0 && <ChartFrame title="Fronteira eficiente e CML" subtitle="Curva da fronteira eficiente e a linha do mercado de capitais tangente à carteira de maior Sharpe.">
      <FrontierCmlChart frontier={data.efficient_frontier} cml={data.cml} tangent={tangent} minvar={minvar} />
    </ChartFrame>}
    <div className="secondary-metric"><strong>Carteira de variância mínima</strong><span>Retorno {percent(minvar.expected_return_pct)} · Risco {percent(minvar.volatility_pct)} · Sharpe {number(minvar.sharpe_ratio, 3)}</span></div>
  </>;
}

function renderCml(data: AnyData) {
  const tangent = data.tangent_portfolio ?? {};
  return <>
    <div className="metric-grid">
      <Metric label="Retorno da tangente" value={percent(tangent.expected_return_pct)} tone={tangent.expected_return_pct >= 0 ? "positive" : "negative"} />
      <Metric label="Risco da tangente" value={percent(tangent.volatility_pct)} />
      <Metric label="Sharpe da tangente" value={number(tangent.sharpe_ratio, 3)} />
      <Metric label="Taxa livre de risco" value={percent(data.selic_annual_pct)} />
    </div>
    {Array.isArray(data.cml) && <ChartFrame title="Linha do Mercado de Capitais (CML)" subtitle="Reta da CML tangente à fronteira eficiente na carteira de maior Sharpe (T).">
      <FrontierCmlChart frontier={data.efficient_frontier} cml={data.cml} tangent={tangent} minvar={data.minimum_variance_portfolio ?? {}} />
    </ChartFrame>}
    <p className="method-note">{data.method_note}</p>
  </>;
}

function renderCapm(data: AnyData) {
  const assets = Array.isArray(data.assets) ? data.assets : [];
  return <>
    <div className="metric-grid">
      <Metric label="IBOVESPA a.a." value={percent(data.market_return_annual_pct)} />
      <Metric label="Meta Selic a.a." value={percent(data.selic_annual_pct)} />
      <Metric label="Ativos analisados" value={String(assets.length)} />
    </div>
    <div className="asset-beta-list">{assets.map((asset: AnyData) => <div className="beta-row" key={asset.ticker}><div><strong>{asset.ticker}</strong><small>Volatilidade {percent(asset.annual_volatility_pct)}</small></div><div><small>Beta</small><strong>{number(asset.beta, 3)}</strong></div><div><small>CAPM esperado</small><strong className={asset.capm_expected_return_pct >= 0 ? "positive-text" : "negative-text"}>{percent(asset.capm_expected_return_pct)}</strong></div></div>)}</div>
    {Array.isArray(data.sml) && <ChartFrame title="Linha do Mercado de Títulos (SML)" subtitle="Retorno esperado pelo CAPM em função do Beta.">
      <ResponsiveContainer width="100%" height="100%"><LineChart data={data.sml} margin={{ top: 8, right: 15, left: 0, bottom: 6 }}><CartesianGrid strokeDasharray="3 3" stroke="#263747" /><XAxis dataKey="beta" type="number" tick={{ fill: "#8fa4b7", fontSize: 10 }} /><YAxis tick={{ fill: "#8fa4b7", fontSize: 10 }} tickFormatter={(v) => `${number(v)}%`} /><Tooltip formatter={(v) => [percent(Number(v)), "Retorno esperado"]} /><Line type="monotone" dataKey="expected_return_pct" name="SML / CAPM" stroke="#739bf2" strokeWidth={2.5} dot={false} /></LineChart></ResponsiveContainer>
    </ChartFrame>}
    <p className="method-note">{data.method_note}</p>
  </>;
}

export function ToolResultView({ name, args, result }: Props) {
  const data = parseToolResult(result);
  if (data?.error) return <div className="tool-pending"><strong>{name.replaceAll("_", " ")}</strong><span>{String(data.error)}</span></div>;
  if (!data) {
    return <div className="tool-pending"><strong>{name.replaceAll("_", " ")}</strong><span>{result ? "Resultado recebido em formato não visualizável." : "Ferramenta em execução…"}</span></div>;
  }
  const titles: Record<string, string> = {
    consultar_acao: "Análise do ativo",
    otimizar_carteira_markowitz: "Otimização de Markowitz",
    calcular_cml: "Carteira tangente e CML",
    calcular_capm_beta: "CAPM e Beta",
  };
  const title = titles[name] ?? name.replaceAll("_", " ");
  return <article className="tool-result-card">
    <div className="tool-result-head"><div><span className="eyebrow">FERRAMENTA QUANTITATIVA</span><h4>{title}</h4></div><span className="source-pill">{data.last_market_date ?? data.period ?? "Dados externos"}</span></div>
    {name === "consultar_acao" && renderAsset(data)}
    {name === "otimizar_carteira_markowitz" && renderOptimization(data)}
    {name === "calcular_cml" && renderCml(data)}
    {name === "calcular_capm_beta" && renderCapm(data)}
    {!titles[name] && <pre>{JSON.stringify(data, null, 2)}</pre>}
    <div className="data-footnote">Fonte: {data.source ?? "Yahoo Finance + Banco Central (SGS 432)"} · Janela: {data.period ?? "ver parâmetros da consulta"}</div>
    {args ? <details className="tool-args"><summary>Parâmetros utilizados</summary><pre>{JSON.stringify(args, null, 2)}</pre></details> : null}
  </article>;
}
