import { FormEvent, useMemo, useState } from "react";
import { useStream } from "@langchain/react";
import { Markdown } from "./components/Markdown";
import { ToolResultView } from "./components/ToolResultView";

type ChatMessage = {
  id?: string;
  type?: string;
  role?: string;
  content?: unknown;
};

type AgentState = { messages: ChatMessage[] };

const suggestions = [
  "Analise PETR4.SA: risco, retorno e Beta",
  "Otimize uma carteira com PETR4.SA, VALE3.SA e ITUB4.SA",
  "Calcule a CML para PETR4.SA, VALE3.SA e ITUB4.SA",
  "Compare o Beta e o CAPM de PETR4.SA e VALE3.SA",
];

function messageText(content: unknown): string {
  if (typeof content === "string") return content;
  if (Array.isArray(content)) {
    return content.map((part) => {
      if (typeof part === "string") return part;
      if (part && typeof part === "object" && "text" in part) return String((part as { text: unknown }).text);
      return "";
    }).join("");
  }
  return content == null ? "" : JSON.stringify(content);
}

export default function App() {
  const [draft, setDraft] = useState("");
  const apiUrl = import.meta.env.VITE_LANGGRAPH_API_URL || window.location.origin;
  const thread = useStream<AgentState>({
    apiUrl,
    assistantId: "investment_agent",
    messagesKey: "messages",
  });

  const messages = useMemo(() => (thread.messages ?? []) as ChatMessage[], [thread.messages]);
  const toolCalls = (thread.toolCalls ?? []) as Array<{
    id?: string;
    name: string;
    args?: unknown;
    output?: unknown;
    status?: string;
    error?: string;
  }>;

  async function sendMessage(text: string) {
    const cleaned = text.trim();
    if (!cleaned || thread.isLoading) return;
    setDraft("");
    await thread.submit({ messages: [{ type: "human", content: cleaned }] });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(draft);
  }

  return (
    <main className="shell">
      {/* Top Header com Marca e Selo Automaclube */}
      <header className="topbar">
        <a href="/" className="brand-wrapper" aria-label="InvestIA - Início">
          <svg
            className="selo-svg"
            width="38"
            height="38"
            viewBox="0 0 64 64"
            role="img"
            aria-label="Selo Automaclube"
          >
            <rect width="64" height="64" rx="15" fill="#0B1826" stroke="#24394F" strokeWidth="1.5" />
            <path
              d="M17 49 32 15 47 49"
              fill="none"
              stroke="#F4F6F3"
              strokeWidth="5"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <path
              d="M21 40H27L30 31 34 47 37 40H43"
              fill="none"
              stroke="#4CC9BF"
              strokeWidth="3.2"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="32" cy="15" r="4.6" fill="#F5A524" />
          </svg>
          <div className="brand-text">
            <span className="eyebrow">LABORATÓRIO DE FINANÇAS QUANTITATIVAS</span>
            <h1>Invest<span>IA</span></h1>
          </div>
        </a>
        <div className="topbar-badge">
          <span>POC Educacional</span>
        </div>
      </header>

      {/* Hero com tipografia Bricolage Grotesque e Instrument Sans */}
      <section className="intro">
        <p className="eyebrow">MERCADO · RISCO · DIVERSIFICAÇÃO</p>
        <h2>Transforme conceitos de finanças em análises visuais.</h2>
        <p className="intro-copy">
          Consulte ações brasileiras, explore carteiras de Markowitz e visualize a CML (Capital Market Line), Beta e CAPM. Cálculos executados em Python com rigor estatístico; a IA orquestra as consultas e contextualiza os resultados.
        </p>
        <div className="method-strip">
          <span>Benchmark: IBOVESPA</span>
          <span>Ativo livre de risco: Meta Selic</span>
          <span>Modelo: Markowitz &amp; CAPM</span>
          <span>Série Histórica Real</span>
        </div>
      </section>

      {/* Área de Trabalho */}
      <section className="workspace">
        <div className="conversation-column">
          <div className="section-heading">
            <div>
              <h3>Assistente de Análise</h3>
              <p>Envie sua tese de investimentos ou escolha uma consulta rápida abaixo.</p>
            </div>
            <span className={`status ${thread.isLoading ? "busy" : "ready"}`}>
              {thread.isLoading ? "Analisando..." : "Pronto para análise"}
            </span>
          </div>

          {messages.length === 0 && (
            <div className="suggestion-grid">
              {suggestions.map((suggestion) => (
                <button className="suggestion" key={suggestion} onClick={() => void sendMessage(suggestion)}>
                  <span>{suggestion}</span>
                  <span aria-hidden="true">↗</span>
                </button>
              ))}
            </div>
          )}

          <div className="messages" aria-live="polite">
            {messages.map((message, index) => {
              const human = message.type === "human" || message.type === "user" || message.role === "user";
              const content = messageText(message.content);
              if (!content) return null;
              return (
                <article
                  className={`message ${human ? "user-message" : "assistant-message"}`}
                  key={message.id ?? `${index}-${content.slice(0, 12)}`}
                >
                  <div className="message-label">{human ? "VOCÊ" : "INVESTIA · IA"}</div>
                  <div className="message-content">{human ? content : <Markdown content={content} />}</div>
                </article>
              );
            })}
            {thread.isLoading && (
              <div className="typing">
                <span /> <span /> <span />
                <em>Calculando fronteira, covariância e consultando modelos…</em>
              </div>
            )}
          </div>

          {toolCalls.length > 0 && (
            <section className="results-section">
              <div className="section-heading result-heading">
                <div>
                  <h3>Resultados da Análise Quantitativa</h3>
                  <p>Métricas e gráficos gerados deterministicamente pelas ferramentas Python.</p>
                </div>
              </div>
              <div className="result-stack">
                {toolCalls.map((toolCall, index) => (
                  <ToolResultView
                    key={toolCall.id ?? `${toolCall.name}-${index}`}
                    name={toolCall.name}
                    args={toolCall.args}
                    result={toolCall.output ?? (toolCall.error ? { error: toolCall.error } : undefined)}
                  />
                ))}
              </div>
            </section>
          )}

          {thread.error ? (
            <div className="error-banner">
              Não foi possível concluir a consulta. Verifique a conexão com a API do agente e tente novamente.
            </div>
          ) : null}

          <form className="composer" onSubmit={handleSubmit}>
            <textarea
              aria-label="Mensagem para a InvestIA"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Ex.: compare o Beta e retorno esperado de PETR4.SA e VALE3.SA..."
              rows={2}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void sendMessage(draft);
                }
              }}
            />
            <button className="send-button" type="submit" disabled={!draft.trim() || thread.isLoading}>
              {thread.isLoading ? "Processando…" : "Enviar ↗"}
            </button>
          </form>
          <p className="composer-hint">Enter para enviar · Shift + Enter para quebra de linha</p>
        </div>

        {/* Sidebar Conceitual */}
        <aside className="method-sidebar">
          <div className="sidebar-card">
            <div className="sidebar-icon">MOD · 01</div>
            <h4>Teoria de Markowitz</h4>
            <p>Otimização de média-variância para encontrar a alocação de carteira que maximiza o índice de Sharpe sob restrição long-only.</p>
          </div>
          <div className="sidebar-card">
            <div className="sidebar-icon">MOD · 02</div>
            <h4>Linha CML</h4>
            <p>Capital Market Line: combina a carteira tangente de máximo Sharpe com o ativo livre de risco (Selic), desenhando a melhor relação risco-retorno.</p>
          </div>
          <div className="sidebar-card">
            <div className="sidebar-icon">MOD · 03</div>
            <h4>CAPM &amp; Beta</h4>
            <p>Mede a sensibilidade de mercado frente ao IBOVESPA e projeta o retorno esperado de equilíbrio com base no risco sistemático.</p>
          </div>
          <div className="disclaimer">
            <strong>Finalidade Educacional</strong>
            <p>Estimativas estatísticas passadas não garantem retornos futuros. Esta ferramenta não constitui recomendação de investimento.</p>
          </div>
        </aside>
      </section>

      {/* Footer padrão ecossistema */}
      <footer>
        <div>
          INVESTIA · LABORATÓRIO DE FINANÇAS <span>·</span> DESIGN SYSTEM AUTOMACLUBE
        </div>
        <div>
          DESENVOLVIDO POR <a href="https://portfolio-anderson-matheus-807538770318.us-central1.run.app" target="_blank" rel="noopener noreferrer" className="footer-link">ANDERSON MATHEUS</a>
        </div>
      </footer>
    </main>
  );
}
