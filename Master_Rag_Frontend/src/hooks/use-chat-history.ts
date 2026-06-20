import { useState, useCallback, useEffect } from "react";

export interface ChatSession {
  id: string;
  title: string;
  messages: DisplayMessageStored[];
  createdAt: string;
  updatedAt: string;
}

export interface DisplayMessageStored {
  id: string;
  role: "user" | "assistant";
  content: string;
  timestamp: string;
  sessionId?: string;
  mode?: string;
  sources?: string | null;
  sourceType?: "wiki" | "amazon";
}

const STORAGE_KEY = "oryzon_chat_sessions";
const MAX_SESSIONS = 50;
const API_BASE_URL = "http://localhost:8000";

interface BackendHistoryItem {
  id?: string;
  _id?: string | { $oid?: string };
  session_id?: string;
  role?: string;
  question?: string;
  answer?: string;
  message?: string;
  content?: string;
  text?: string;
  timestamp?: string;
  created_at?: string;
  mode?: string;
  sources?: string | null;
  source_type?: "wiki" | "amazon";
  sourceType?: "wiki" | "amazon";
  user_id?: string;
}

type BackendHistoryResponse =
  | BackendHistoryItem[]
  | {
      chat_history?: BackendHistoryItem[];
      history?: BackendHistoryItem[];
      messages?: BackendHistoryItem[];
    };

function loadSessions(): ChatSession[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveSessions(sessions: ChatSession[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(sessions.slice(0, MAX_SESSIONS)));
}

function toArray(data: BackendHistoryResponse): BackendHistoryItem[] {
  if (Array.isArray(data)) return data;
  return data.chat_history ?? data.history ?? data.messages ?? [];
}

function normalizeId(raw: BackendHistoryItem["_id"] | BackendHistoryItem["id"], fallback: string): string {
  if (typeof raw === "string") return raw;
  if (raw && typeof raw === "object" && "$oid" in raw && raw.$oid) return raw.$oid;
  return fallback;
}

function extractModePrefix(text: string): { content: string; mode?: string } {
  const match = text.match(/^\s*\[MODE:([^\]]+)\]\s*/i);
  if (!match) return { content: text };
  return {
    mode: match[1]?.trim().toUpperCase(),
    content: text.slice(match[0].length),
  };
}

function splitSourcesBlock(text: string): { body: string; sources?: string } {
  // Handles markers like ---SOURCES---, ----SOURCES----, or with unicode dashes.
  const marker = /[\n\r]?\s*[—-]{3,}\s*SOURCES\s*[—-]{3,}\s*/i;
  const match = marker.exec(text);
  if (!match || match.index < 0) {
    return { body: text };
  }
  const body = text.slice(0, match.index);
  const sources = text.slice(match.index + match[0].length);
  return { body, sources: sources.trim() || undefined };
}

function detectSourceType(item: BackendHistoryItem, body: string, sources?: string): "wiki" | "amazon" | undefined {
  const candidates = [item.source_type, item.sourceType]
    .filter(Boolean)
    .map((v) => String(v).toLowerCase());

  if (candidates.some((v) => v.includes("wiki"))) return "wiki";
  if (candidates.some((v) => v.includes("amazon"))) return "amazon";

  const blob = `${item.sources ?? ""} ${sources ?? ""} ${body}`.toLowerCase();
  if (blob.includes("wikipedia") || blob.includes("wiki")) return "wiki";
  if (blob.includes("amazon")) return "amazon";
  return undefined;
}

function normalizeMessages(item: BackendHistoryItem, index: number): DisplayMessageStored[] {
  const timestamp = item.timestamp || item.created_at || new Date().toISOString();
  const baseId = normalizeId(item._id ?? item.id, `msg-${index}-${timestamp}`);

  // Some backends store one record as question+answer pair.
  if (item.question || item.answer) {
    const messages: DisplayMessageStored[] = [];
    if (item.question?.trim()) {
      messages.push({
        id: `${baseId}-q`,
        role: "user",
        content: item.question.trim(),
        timestamp,
        sessionId: item.session_id,
      });
    }
    if (item.answer?.trim()) {
      const { body, sources: inlineSources } = splitSourcesBlock(item.answer);
      const parsed = extractModePrefix(body);
      const content = parsed.content.replace(/\s+\n/g, "\n").trim();
      if (content) {
        messages.push({
          id: `${baseId}-a`,
          role: "assistant",
          content,
          timestamp,
          sessionId: item.session_id,
          mode: (parsed.mode || item.mode || undefined)?.toUpperCase(),
          sources: item.sources ?? inlineSources?.trim() ?? undefined,
          sourceType: detectSourceType(item, content, inlineSources),
        });
      }
    }
    return messages;
  }

  const roleRaw = (item.role || "").toLowerCase();
  const role: "user" | "assistant" = roleRaw === "user" ? "user" : "assistant";
  const rawContent = item.message || item.content || item.text || "";
  if (!rawContent.trim()) return [];

  const { body, sources: inlineSources } = splitSourcesBlock(rawContent);
  const parsed = role === "assistant" ? extractModePrefix(body) : { content: body, mode: undefined };
  const content = parsed.content.replace(/\s+\n/g, "\n").trim();
  if (!content) return [];
  const mode = (parsed.mode || item.mode || undefined)?.toUpperCase();
  const sourceType = detectSourceType(item, content, inlineSources);
  return [
    {
      id: baseId,
      role,
      content,
      timestamp,
      sessionId: item.session_id,
      mode,
      sources: item.sources ?? inlineSources?.trim() ?? undefined,
      sourceType,
    },
  ];
}

function buildSessionsFromHistory(items: BackendHistoryItem[]): ChatSession[] {
  const normalized = items
    .flatMap((item, index) => normalizeMessages(item, index))
    .sort((a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime());

  if (normalized.length === 0) return [];

  const bySessionId = new Map<string, ChatSession>();
  let legacyCounter = 0;

  normalized.forEach((msg) => {
    const sid = msg.sessionId || `legacy-${legacyCounter++}`;
    const existing = bySessionId.get(sid);
    if (!existing) {
      bySessionId.set(sid, {
        id: sid,
        title: msg.role === "user" ? msg.content.slice(0, 60) || "Conversation" : "Conversation",
        messages: [msg],
        createdAt: msg.timestamp,
        updatedAt: msg.timestamp,
      });
      return;
    }

    existing.messages.push(msg);
    existing.updatedAt = msg.timestamp;
    if (existing.title === "Conversation" && msg.role === "user") {
      existing.title = msg.content.slice(0, 60) || "Conversation";
    }
  });

  return Array.from(bySessionId.values()).sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

export function useChatHistory() {
  const [sessions, setSessions] = useState<ChatSession[]>(loadSessions);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);

  useEffect(() => {
    saveSessions(sessions);
  }, [sessions]);

  useEffect(() => {
    const loadFromBackend = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/get-chat-history`);
        if (!response.ok) return;
        const data = (await response.json()) as BackendHistoryResponse;
        const remoteSessions = buildSessionsFromHistory(toArray(data));
        if (remoteSessions.length === 0) return;

        // Keep local non-empty drafts/sessions that are not from backend history ids.
        setSessions((prev) => {
          const remoteIds = new Set(remoteSessions.map((s) => s.id));
          const localNonEmpty = prev.filter((s) => s.messages.length > 0 && !remoteIds.has(s.id));
          return [...localNonEmpty, ...remoteSessions].slice(0, MAX_SESSIONS);
        });
      } catch {
        // Keep local history if backend history is unavailable.
      }
    };

    loadFromBackend();
  }, []);

  const createSession = useCallback(() => {
    // Draft-only session: not inserted into sidebar/storage until it has messages.
    const draft: ChatSession = {
      id: crypto.randomUUID(),
      title: "New Chat",
      messages: [],
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    };
    setActiveSessionId(draft.id);
    return draft;
  }, []);

  const updateSession = useCallback((id: string, messages: DisplayMessageStored[]) => {
    setSessions((prev) => {
      const title = messages.find((m) => m.role === "user")?.content.slice(0, 60) || "New Chat";
      const updatedAt = new Date().toISOString();

      const existingIndex = prev.findIndex((s) => s.id === id);
      if (existingIndex >= 0) {
        return prev.map((s) => (s.id === id ? { ...s, messages, title, updatedAt } : s));
      }

      // If this is a draft id, persist it only once it has real content.
      if (messages.length === 0) return prev;
      const createdAt = messages[0]?.timestamp || updatedAt;
      const inserted: ChatSession = { id, title, messages, createdAt, updatedAt };
      return [inserted, ...prev];
    });
  }, []);

  const deleteSession = useCallback((id: string) => {
    setSessions((prev) => prev.filter((s) => s.id !== id));
    if (activeSessionId === id) setActiveSessionId(null);
  }, [activeSessionId]);

  const getActiveSession = useCallback(() => {
    return sessions.find((s) => s.id === activeSessionId) || null;
  }, [sessions, activeSessionId]);

  return {
    sessions,
    activeSessionId,
    setActiveSessionId,
    createSession,
    updateSession,
    deleteSession,
    getActiveSession,
  };
}
