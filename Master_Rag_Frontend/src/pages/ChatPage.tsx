import { useState, useRef, useEffect, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { useAuth } from "@/contexts/AuthContext";
import { ragApi } from "@/lib/api";
import { formatTimestamp } from "@/lib/time";
import ChatSidebar from "@/components/ChatSidebar";
import SourcesPanel, { parseSources, type ParsedSource } from "@/components/SourcesPanel";
import { Button } from "@/components/ui/button";
import { Loader2, ArrowUp, Copy, Check, Bot, FileText, ChevronDown } from "lucide-react";
import { useToast } from "@/hooks/use-toast";
import { useChatHistory, type DisplayMessageStored } from "@/hooks/use-chat-history";
import { cn } from "@/lib/utils";

interface DisplayMessage extends DisplayMessageStored {}
type SourceType = "wiki" | "amazon" | null;
const SOURCE_TYPE_STORAGE_KEY = "oryzon_source_type";

// ─── Inline SourceSelect ───────────────────────────────────────────────────

interface SourceOption {
  label: string;
  value: string;
}

interface SourceSelectProps {
  options: SourceOption[];
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
}

const SOURCE_ICONS: Record<string, React.ReactNode> = {
  amazon: (
    <img
      src="/amaa.jpg"
      alt="Amazon"
      className="h-5 w-5 object-contain"
    />
  ),
  wiki: (
    <img
      src="/ww.png"
      alt="Wiki"
      className="h-4 w-4 object-contain"
    />
  ),
};

const SOURCE_LABEL_COLORS: Record<string, string> = {
  amazon: "text-orange-200",
  wiki: "text-[rgb(54,214,130)]",
};

const SourceSelect = ({ options, value, onChange, placeholder = "Sélectionner la source" }: SourceSelectProps) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  const selected = options.find((o) => o.value === value);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  return (
    <div ref={ref} className="relative shrink-0">
      {/* Trigger Button */}
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className={`
          flex items-center gap-2 rounded-xl px-3 py-2
          text-sm font-semibold
          border border-white/10
          bg-card/70 hover:bg-card
          transition-all duration-150
          focus:outline-none focus:ring-1 focus:ring-secondary/50
          ${selected ? (SOURCE_LABEL_COLORS[selected.value] ?? "text-foreground") : "text-muted-foreground"}
        `}
      >
        {selected ? (
          <>
            {SOURCE_ICONS[selected.value] ?? null}
            <span>{selected.label}</span>
          </>
        ) : (
          <span>{placeholder}</span>
        )}
        <ChevronDown
          size={13}
          className={`text-muted-foreground transition-transform duration-200 ${open ? "rotate-180" : ""}`}
        />
      </button>

      {/* Dropdown */}
      {open && (
        <div
          className="
            absolute bottom-full right-0 mb-2 z-50
            min-w-[190px] overflow-hidden
            rounded-xl border border-border/60
            bg-card/95 shadow-xl shadow-black/40 backdrop-blur-sm
            animate-in fade-in-0 zoom-in-95 duration-100
          "
        >
          <div className="px-2 py-1.5">
            <p className="px-2 py-1 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground/60 select-none">
              Choisissez une source 
            </p>
            {options.map((option) => {
              const isSelected = option.value === value;
              return (
                <button
                  key={option.value}
                  type="button"
                  onClick={() => {
                    onChange(option.value);
                    setOpen(false);
                  }}
                  className={`
                    flex w-full items-center gap-3 rounded-lg px-3 py-2.5
                    text-sm font-semibold
                    transition-colors duration-100
                    ${
                      isSelected
                        ? option.value === "amazon"
                          ? "bg-orange-500/10 text-orange-200 ring-1 ring-orange-400/30"
                          : "bg-[rgb(54,214,130)]/12 text-[rgb(54,214,130)] ring-1 ring-[rgb(54,214,130)]/35"
                        : "text-muted-foreground hover:bg-muted/50 hover:text-foreground"
                    }
                  `}
                >
                  <span className="flex h-6 w-6 items-center justify-center rounded-md bg-muted/40">
                    {SOURCE_ICONS[option.value] ?? null}
                  </span>
                  <span className="flex-1 text-left">{option.label}</span>
                  {isSelected && (
                    <Check
                      size={14}
                      className={option.value === "amazon" ? "text-orange-300" : "text-[rgb(54,214,130)]"}
                    />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

// ─── ChatPage ─────────────────────────────────────────────────────────────

const ChatPage = () => {
  const [messages, setMessages] = useState<DisplayMessage[]>([]);
  const [question, setQuestion] = useState("");
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [sourcesOpen, setSourcesOpen] = useState(false);
  const [activeSources, setActiveSources] = useState<ParsedSource[]>([]);
  const [sourceType, setSourceType] = useState<SourceType>(() => {
    const stored = localStorage.getItem(SOURCE_TYPE_STORAGE_KEY);
    return stored === "wiki" || stored === "amazon" ? stored : "amazon";
  });
  const scrollRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const isStreamingRef = useRef(false);
  const { logout, username } = useAuth();
  const navigate = useNavigate();
  const { toast } = useToast();
  const history = useChatHistory();

  const normalizeAssistant = useCallback(
    (text: string) =>
      text
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n")
        .trim(),
    []
  );

  const prefixBoldOpeningLines = useCallback(
    (text: string) =>
      text
        .split("\n")
        .map((line) => {
          const startsAsBold = /^\s*\*\*/.test(line);
          const alreadyBulleted = /^\s*(?:[-*]|[0-9]+\.)\s+/.test(line);
          const blockQuote = /^\s*>/.test(line);
          if (startsAsBold && !alreadyBulleted && !blockQuote) {
            return line.replace(/^(\s*)/, "$1- ");
          }
          return line;
        })
        .join("\n"),
    []
  );

  const normalizeAssistantSoft = useCallback(
    (text: string) =>
      text
        .replace(/[ \t]+\n/g, "\n")
        .replace(/\n{3,}/g, "\n\n"),
    []
  );

  const userInitial = username?.trim()?.charAt(0)?.toUpperCase() || "U";
  const isNewChat = messages.length === 0;
  const parseModeTag = (text: string) => {
    const match = text.match(/^\s*\[MODE:([^\]]+)\]\s*/i);
    return {
      mode: match?.[1]?.trim().toUpperCase(),
      content: match ? text.slice(match[0].length) : text,
    };
  };

  const getAssistantIcon = (mode?: string) => {
    const normalized = mode?.toUpperCase();
    if (normalized === "RAG") return "/brand-logo.png";
    if (normalized === "GENERIC") return "/mistral.png";
    return null;
  };

  const scrollToBottom = useCallback(() => {
    setTimeout(() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: "smooth" }), 50);
  }, []);

  useEffect(scrollToBottom, [messages, scrollToBottom]);

  useEffect(() => {
    if (sourceType) {
      localStorage.setItem(SOURCE_TYPE_STORAGE_KEY, sourceType);
      return;
    }
    localStorage.removeItem(SOURCE_TYPE_STORAGE_KEY);
  }, [sourceType]);

  const persistMessages = useCallback(
    (msgs: DisplayMessage[]) => {
      if (history.activeSessionId) {
        history.updateSession(history.activeSessionId, msgs);
      }
    },
    [history.activeSessionId, history.updateSession]
  );

  const handleNewChat = () => {
    history.createSession();
    setMessages([]);
    setQuestion("");
    setSourcesOpen(false);
    setActiveSources([]);
  };

  const handleSelectSession = (id: string) => {
    history.setActiveSessionId(id);
    const selected = history.sessions.find((s) => s.id === id);
    if (selected) {
      setMessages(selected.messages);
    }
  };

  const handleDeleteSession = (id: string) => {
    void deleteSessionEverywhere(id);
  };

  const deleteSessionEverywhere = useCallback(
    async (id: string) => {
      const wasActive = history.activeSessionId === id;
      history.deleteSession(id);
      if (wasActive) {
        setMessages([]);
        setQuestion("");
        setSourcesOpen(false);
        setActiveSources([]);
      }

      try {
        await ragApi.deleteChatSession(id);
      } catch {
        // Backend endpoint may not exist yet. Frontend local deletion is already done.
      }
    },
    [history]
  );

  const handleSend = async () => {
    const q = question.trim();
    if (!q || loading) return;
    if (q.length > 2000) {
      toast({ title: "Trop long", description: "La question doit contenir moins de 2000 caractères.", variant: "destructive" });
      return;
    }

    let sessionId = history.activeSessionId;
    if (!sessionId) {
      const session = history.createSession();
      sessionId = session.id;
    }

    const userMsg: DisplayMessage = {
      id: crypto.randomUUID(),
      role: "user",
      content: q,
      timestamp: new Date().toISOString(),
      sourceType: sourceType ?? undefined,
    };
    const newMessages = [...messages, userMsg];
    setMessages(newMessages);
    setQuestion("");
    setLoading(true);
    isStreamingRef.current = true;

    if (textareaRef.current) textareaRef.current.style.height = "auto";

    try {
      const chatHistory = newMessages.map((m) => ({ role: m.role, content: m.content }));

      const assistantMsgId = crypto.randomUUID();
      const assistantMsg: DisplayMessage = {
        id: assistantMsgId,
        role: "assistant",
        content: "",
        timestamp: new Date().toISOString(),
        sourceType: sourceType ?? undefined,
      };
      const withAssistant = [...newMessages, assistantMsg];
      setMessages(withAssistant);

      let accumulated = "";

      await ragApi.askStream(
        { question: q, chat_history: chatHistory, source_type: sourceType, session_id: sessionId || undefined },
        (chunk) => {
          accumulated += chunk;
          const [answerPart] = accumulated.split("---SOURCES---");
          const { mode, content } = parseModeTag(answerPart);
          const cleaned = prefixBoldOpeningLines(normalizeAssistantSoft(content));
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantMsgId ? { ...m, content: cleaned, ...(mode ? { mode } : {}) } : m
            )
          );
        },
        () => {
          const [answerPart, sourcesPart] = accumulated.split("---SOURCES---");
          const { mode, content } = parseModeTag(answerPart);
          const finalAnswer = prefixBoldOpeningLines(normalizeAssistant(content));
          const parsed = sourcesPart ? parseSources(sourcesPart) : [];
          if (parsed.length > 0) {
            setActiveSources(parsed);
            setSourcesOpen(true);
          }
          setMessages((prev) => {
            const final = prev.map((m) =>
              m.id === assistantMsgId
                ? {
                    ...m,
                    content: finalAnswer,
                    timestamp: new Date().toISOString(),
                    sources: sourcesPart?.trim() || undefined,
                    ...(mode ? { mode } : {}),
                  }
                : m
            );
            persistMessages(final);
            return final;
          });
          isStreamingRef.current = false;
          setLoading(false);
        },
        (errMsg) => {
          toast({ title: "Erreur", description: errMsg, variant: "destructive" });
          setMessages((prev) => prev.filter((m) => m.id !== assistantMsgId || m.content));
          persistMessages(newMessages);
          isStreamingRef.current = false;
          setLoading(false);
        },
        (backendSessionId) => {
          if (backendSessionId && history.activeSessionId !== backendSessionId) {
            history.setActiveSessionId(backendSessionId);
          }
        }
      );
      return;
    } catch (err: any) {
      const detail = err.response?.data?.detail || "Impossible d'obtenir une réponse";
      toast({ title: "Erreur", description: detail, variant: "destructive" });
      persistMessages(newMessages);
      isStreamingRef.current = false;
    } finally {
      isStreamingRef.current = false;
      setLoading(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleClear = () => {
    const activeId = history.activeSessionId;
    if (!activeId) return;
    if (window.confirm("Supprimer cette session de discussion ?")) {
      void deleteSessionEverywhere(activeId);
      toast({ title: "Session de discussion supprimée" });
    }
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleLogout = () => {
    logout();
    navigate("/login", { replace: true });
  };

  const handleTextareaInput = () => {
    const el = textareaRef.current;
    if (el) {
      el.style.height = "auto";
      el.style.height = Math.min(el.scrollHeight, isNewChat ? 220 : 140) + "px";
    }
  };

  const renderSources = (sources: string) => {
    const sourcePattern = /\[S(\d+)\]\s*([^,\[]*?)(?:\s*-\s*(https?:\/\/[^\s,\]]+))?(?:,|$)/g;
    const parsed: { label: string; title: string; url?: string }[] = [];
    let match;
    while ((match = sourcePattern.exec(sources)) !== null) {
      parsed.push({
        label: `[S${match[1]}]`,
        title: match[2].trim(),
        url: match[3] || undefined,
      });
    }

    if (parsed.length === 0) {
      return <span>{sources}</span>;
    }

    return (
      <div className="space-y-1.5">
        {parsed.map((src, i) => (
          <div key={i} className="flex items-start gap-2">
            <span className="inline-flex shrink-0 items-center rounded bg-secondary/20 px-1.5 py-0.5 text-xs font-semibold text-secondary">
              {src.label}
            </span>
            {src.url ? (
              <a
                href={src.url}
                target="_blank"
                rel="noopener noreferrer"
                className="text-xs text-secondary underline underline-offset-2 hover:text-accent transition-colors break-all"
              >
                {src.title || src.url}
              </a>
            ) : (
              <span className="text-xs text-muted-foreground">{src.title}</span>
            )}
          </div>
        ))}
      </div>
    );
  };

  const renderComposer = (large: boolean) => (
    <div className={cn("mx-auto flex w-full", large ? "max-w-3xl" : "max-w-2xl")}>
      <div
        className={cn(
          "relative flex w-full flex-col rounded-2xl border border-white/10 bg-[linear-gradient(180deg,rgba(255,255,255,0.05),rgba(255,255,255,0.02))] shadow-[0_18px_45px_-28px_rgba(0,0,0,0.8)] backdrop-blur-sm",
          large ? "px-3 py-2.5" : "px-3 py-2"
        )}
      >
        <textarea
          ref={textareaRef}
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onInput={handleTextareaInput}
          onKeyDown={handleKeyDown}
          placeholder="Posez une question..."
          rows={1}
          maxLength={2000}
          className={cn(
            "w-full resize-none overflow-y-auto bg-transparent px-1 leading-relaxed text-foreground placeholder:text-muted-foreground/90 focus:outline-none [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
            large ? "min-h-[64px] max-h-[220px] py-1.5 text-base" : "min-h-[42px] max-h-[140px] py-1 text-sm"
          )}
        />
        <div className="mt-2 flex items-center justify-end gap-2">
          <SourceSelect
            options={[
              { label: "Amazon Seller Uni Docs", value: "amazon" },
              { label: "Wiki Agency Docs", value: "wiki" },
            ]}
            value={sourceType ?? ""}
            onChange={(v) => setSourceType(v as SourceType)}
            placeholder="Choisissez une option"
          />
          <Button
            onClick={handleSend}
            disabled={!question.trim() || loading}
            className="h-10 w-10 shrink-0 rounded-xl bg-[#cf6f43] text-white transition-colors hover:bg-[#dd7a4a] disabled:bg-[#8a4f33] disabled:text-white/70"
            size="icon"
          >
            {loading ? <Loader2 size={16} className="animate-spin" /> : <ArrowUp size={17} />}
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-screen bg-[hsl(223_62%_11%)]">
      {/* Sidebar */}
      <ChatSidebar
        sessions={history.sessions}
        activeSessionId={history.activeSessionId}
        username={username}
        onSelect={handleSelectSession}
        onNew={handleNewChat}
        onDelete={handleDeleteSession}
        onSourcesToggle={() => setSourcesOpen(!sourcesOpen)}
        onClear={handleClear}
        onLogout={handleLogout}
        sourcesOpen={sourcesOpen}
        sourcesCount={activeSources.length}
        open={sidebarOpen}
        onToggle={() => setSidebarOpen(!sidebarOpen)}
      />

      {/* Main */}
      <div className="flex flex-1 flex-col">
        {/* Messages */}
        <div ref={scrollRef} className="flex-1 overflow-y-auto scrollbar-thin px-4 py-6 md:px-8">
          <div
            className={cn(
              "mx-auto w-full",
              isNewChat ? "flex min-h-full max-w-3xl items-center justify-center" : "max-w-3xl space-y-6"
            )}
          >
            {isNewChat && (
              <div className="flex w-full flex-col items-center justify-center text-center animate-fade-in">
                <img src="/brand-logo.png" alt="Oryzon" className="mb-6 h-20 w-20 object-contain" />
                <h2 className="max-w-3xl text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
                  Choisissez votre expert, posez votre question !
                </h2>
                <div className="mt-8 w-full">{renderComposer(true)}</div>
              </div>
            )}

            {messages.map((msg) => (
              <div key={msg.id} className="animate-fade-in">
                {msg.role === "user" ? (
                  <div className="flex justify-end gap-2">
                    <div className="max-w-[80%] rounded-2xl rounded-br-md bg-primary px-3 py-2.5 text-left">
                      <p className="text-sm text-primary-foreground whitespace-pre-wrap">{msg.content}</p>
                      <p className="mt-1 text-right text-[10px] text-primary-foreground/50">
                        {formatTimestamp(msg.timestamp)}
                      </p>
                    </div>
                    <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary/20 text-sm font-semibold uppercase text-secondary">
                      {userInitial}
                    </div>
                  </div>
                ) : (
                  <div className="flex gap-3">
                    <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary/20 overflow-hidden">
                      {getAssistantIcon(msg.mode) ? (
                        <img
                          src={getAssistantIcon(msg.mode)!}
                          alt={msg.mode ?? "assistant"}
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <Bot size={18} className="text-secondary" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="rounded-2xl rounded-tl-md border border-border bg-card px-3 py-2.5">
                        {msg.mode && (
                          <span
                            className={`mb-2 inline-block rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                              msg.mode.toUpperCase() === "RAG"
                                ? "bg-secondary/20 text-secondary"
                                : "bg-muted text-muted-foreground"
                            }`}
                          >
                            {msg.mode}
                          </span>
                        )}
                        {msg.sourceType && (
                          <span
                            className={`mb-2 ml-2 inline-block rounded-full px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                              msg.sourceType === "wiki"
                                ? "bg-indigo-500/20 text-indigo-300"
                                : "bg-orange-500/20 text-orange-300"
                            }`}
                          >
                            {msg.sourceType === "wiki" ? "Wiki" : "Amazon"}
                          </span>
                        )}
                        <div className="text-sm text-foreground leading-relaxed prose prose-invert prose-sm max-w-none space-y-1.5 prose-p:my-1.5 prose-ul:my-1.5 prose-ol:my-1.5 prose-li:my-1 prose-strong:text-foreground prose-a:text-secondary prose-a:underline prose-hr:border-border prose-headings:text-foreground prose-code:text-secondary prose-code:bg-secondary/10 prose-code:px-1 prose-code:py-0.5 prose-code:rounded">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.content}</ReactMarkdown>
                        </div>

                        {msg.sources && (
                          <button
                            onClick={() => {
                              setActiveSources(parseSources(msg.sources!));
                              setSourcesOpen(true);
                            }}
                            className="mt-3 flex items-center gap-1.5 rounded-lg border border-secondary/20 bg-secondary/5 px-3 py-2 text-[11px] font-semibold text-secondary transition-colors hover:bg-secondary/10"
                          >
                            <FileText size={13} />
                            Voir les sources ({parseSources(msg.sources!).length})
                          </button>
                        )}

                        <div className="mt-2 flex items-center justify-between">
                          <p className="text-[10px] text-muted-foreground">{formatTimestamp(msg.timestamp)}</p>
                          <button
                            onClick={() => handleCopy(msg.id, msg.content)}
                            className="rounded p-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
                            title="Copier la réponse"
                          >
                            {copiedId === msg.id ? <Check size={14} className="text-secondary" /> : <Copy size={14} />}
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex gap-3 animate-fade-in">
                <div className="mt-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-secondary/20 animate-pulse-glow">
                  <Bot size={18} className="text-secondary" />
                </div>
                <div className="rounded-2xl rounded-tl-md border border-border bg-card px-4 py-4">
                  <div className="flex gap-1.5">
                    {[0, 1, 2].map((i) => (
                      <div
                        key={i}
                        className="h-2 w-2 rounded-full bg-secondary"
                        style={{ animation: `typing-dot 1.4s ease-in-out ${i * 0.2}s infinite` }}
                      />
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {!isNewChat && (
          <div className="border-t border-border bg-card px-3 py-2.5 md:px-8">
            {renderComposer(false)}
            <p className="mx-auto mt-2 max-w-3xl text-center text-[10px] text-muted-foreground">
            </p>
          </div>
        )}
      </div>

      {/* Sources Panel */}
      {sourcesOpen && (
        <SourcesPanel sources={activeSources} onClose={() => setSourcesOpen(false)} />
      )}
    </div>
  );
};

export default ChatPage;
