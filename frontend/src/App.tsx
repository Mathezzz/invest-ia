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
      <header className="topbar">
        <div className="brand-mark">IA</div>
        <div>
          <div className="eyebrow">LABORATÓRIO DE FINANÇAS</div>
          <h1>InvestIA</h1>
        </div>
        <span className="environment-label">POC educacional</span>
      </header>

      <section className="intro">
        <p className="eyebrow">MERCADO · RISCO · DIVERSIFICAÇÃO</p>
        <h2>Transforme conceitos de finanças em análises visuais.</h2>
        <p className="intro-copy">
          Consulte ações, explore carteiras de Markowitz e visualize CML, Beta e CAPM. Os cálculos são executados em Python; a IA organiza a consulta e explica os resultados.
        </p>
        <div className="method-strip">
          <span>Benchmark: IBOVESPA</span><span>Taxa livre de risco: meta Selic</span><span>Dados históricos</span>
        </div>
      </section>

      <section className="workspace">
        <div className="conversation-column">
          <div className="section-heading">
            <div>
              <h3>Assistente de análise</h3>
              <p>Faça uma pergunta ou comece por um exemplo.</p>
            </div>
            <span className={`status ${thread.isLoading ? "busy" : "ready"}`}>
              {thread.isLoading ? "Analisando" : "Pronto"}
            </span>
          </div>

          {messages.length === 0 && (
            <div className="suggestion-grid">
              {suggestions.map((suggestion) => (
                <button className="suggestion" key={suggestion} onClick={() => void sendMessage(suggestion)}>
                  <span>{suggestion}</span><span aria-hidden="true">↗</span>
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
                <article className={`message ${human ? "user-message" : "assistant-message"}`} key={message.id ?? `${index}-${content.slice(0, 12)}`}>
                  <div className="message-label">{human ? "VOCÊ" : "INVESTIA"}</div>
                  <div className="message-content">{human ? content : <Markdown content={content} />}</div>
                </article>
              );
            })}
            {thread.isLoading && <div className="typing"><span /> <span /> <span /> <em>Calculando e consultando ferramentas…</em></div>}
          </div>

          {toolCalls.length > 0 && (
            <section className="results-section">
              <div className="section-heading result-heading">
                <div><h3>Resultados da análise</h3><p>Componentes renderizados a partir das ferramentas.</p></div>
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

          {thread.error ? <div className="error-banner">Não foi possível concluir a consulta. Verifique a API do agente e tente novamente.</div> : null}

          <form className="composer" onSubmit={handleSubmit}>
            <textarea
              aria-label="Mensagem para a InvestIA"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              placeholder="Ex.: compare o Beta de PETR4.SA e VALE3.SA..."
              rows={2}
              onKeyDown={(event) => {
                if (event.key === "Enter" && !event.shiftKey) {
                  event.preventDefault();
                  void sendMessage(draft);
                }
              }}
            />
            <button className="send-button" type="submit" disabled={!draft.trim() || thread.isLoading}>
              {thread.isLoading ? "Aguarde…" : "Enviar ↗"}
            </button>
          </form>
          <p className="composer-hint">Enter para enviar · Shift + Enter para nova linha</p>
        </div>

        <aside className="method-sidebar">
          <div className="sidebar-card">
            <div className="sidebar-icon">01</div><h4>Markowitz</h4>
            <p>Encontra combinações de ativos para equilibrar retorno esperado e risco, sob restrição long-only.</p>
          </div>
          <div className="sidebar-card">
            <div className="sidebar-icon">02</div><h4>CML</h4>
            <p>Relaciona retorno esperado à volatilidade ao combinar a carteira tangente com o ativo sem risco.</p>
          </div>
          <div className="sidebar-card">
            <div className="sidebar-icon">03</div><h4>CAPM / SML</h4>
            <p>Usa o Beta contra o IBOVESPA para calcular o retorno esperado pelo modelo CAPM.</p>
          </div>
          <div className="disclaimer">
            <strong>Uso educacional</strong>
            <p>Estimativas históricas não garantem retornos futuros. Esta aplicação não é recomendação de investimento.</p>
          </div>
        </aside>
      </section>
      <footer>INVESTIA POC <span>·</span> PYTHON + LANGGRAPH + REACT</footer>
    </main>
  );
}
