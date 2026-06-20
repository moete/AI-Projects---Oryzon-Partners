import axios from "axios";

const API_BASE_URL = "http://localhost:8000";

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    "Content-Type": "application/json",
  },
});

// Attach auth token to every request
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("authToken");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

// Handle 401 responses
api.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem("authToken");
      window.location.href = "/login";
    }
    return Promise.reject(error);
  }
);

export interface LoginRequest {
  username: string;
  password: string;
}

export interface LoginResponse {
  access_token: string;
  token_type: string;
}

export interface ChatMessage {
  role: string;
  content: string;
}

export interface AskRequest {
  question: string;
  chat_history: ChatMessage[];
  source_type?: "wiki" | "amazon" | null;
  session_id?: string;
}

export interface AskResponse {
  mode: string;
  answer: string;
  sources: string | null;
  timestamp: string;
}

export interface GlobalChatHistoryItem {
  id?: string;
  _id?: string | { $oid?: string };
  session_id?: string;
  role?: string;
  content?: string;
  message?: string;
  text?: string;
  timestamp?: string;
  created_at?: string;
  mode?: string;
  sources?: string | null;
  source_type?: "wiki" | "amazon";
  sourceType?: "wiki" | "amazon";
  question?: string;
  answer?: string;
}

export type GlobalChatHistoryResponse =
  | GlobalChatHistoryItem[]
  | { chat_history?: GlobalChatHistoryItem[]; history?: GlobalChatHistoryItem[]; messages?: GlobalChatHistoryItem[] };

const splitSourcesBlock = (text: string): { body: string; sources?: string } => {
  const marker = /[\n\r]?\s*[—-]{3,}\s*SOURCES\s*[—-]{3,}\s*/i;
  const match = marker.exec(text);
  if (!match || match.index < 0) return { body: text };
  const body = text.slice(0, match.index);
  const sources = text.slice(match.index + match[0].length).trim();
  return { body, sources: sources || undefined };
};

const detectSourceType = (item: GlobalChatHistoryItem, body: string, sources?: string): "wiki" | "amazon" | undefined => {
  const candidates = [item.source_type, item.sourceType]
    .filter(Boolean)
    .map((v) => String(v).toLowerCase());
  if (candidates.some((v) => v.includes("wiki"))) return "wiki";
  if (candidates.some((v) => v.includes("amazon"))) return "amazon";

  const blob = `${sources ?? ""} ${item.sources ?? ""} ${body}`.toLowerCase();
  if (blob.includes("wiki") || blob.includes("wikipedia")) return "wiki";
  if (blob.includes("amazon")) return "amazon";
  return undefined;
};

const normalizeHistoryItem = (item: GlobalChatHistoryItem): GlobalChatHistoryItem => {
  const next: GlobalChatHistoryItem = { ...item };

  const normalizeField = (value?: string) => {
    if (!value) return { body: value, sources: undefined as string | undefined };
    const { body, sources } = splitSourcesBlock(value);
    return { body: body.trim(), sources };
  };

  const a = normalizeField(next.answer);
  const c = normalizeField(next.content);
  const m = normalizeField(next.message);
  const t = normalizeField(next.text);

  if (next.answer) next.answer = a.body;
  if (next.content) next.content = c.body;
  if (next.message) next.message = m.body;
  if (next.text) next.text = t.body;

  const mergedSources = next.sources || a.sources || c.sources || m.sources || t.sources;
  if (mergedSources) next.sources = mergedSources;

  const body = next.answer || next.content || next.message || next.text || "";
  const detected = detectSourceType(next, body, mergedSources);
  if (detected && !next.source_type && !next.sourceType) {
    next.source_type = detected;
  }

  return next;
};

const normalizeHistoryResponse = (data: GlobalChatHistoryResponse): GlobalChatHistoryResponse => {
  if (Array.isArray(data)) return data.map(normalizeHistoryItem);
  return {
    ...data,
    chat_history: data.chat_history?.map(normalizeHistoryItem),
    history: data.history?.map(normalizeHistoryItem),
    messages: data.messages?.map(normalizeHistoryItem),
  };
};

export const authApi = {
  login: (data: LoginRequest) => api.post<LoginResponse>("/auth/login", data),
};

export const ragApi = {
  ask: (data: AskRequest) => api.post<AskResponse>("/rag/ask", data),

  askStream: async (
    data: AskRequest,
    onChunk: (text: string) => void,
    onDone: () => void,
    onError: (err: string) => void,
    onSessionId?: (sessionId: string) => void
  ) => {
    const token = localStorage.getItem("authToken");
    try {
      const response = await fetch(`${API_BASE_URL}/rag/ask/stream`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(data),
      });

      if (!response.ok) {
        if (response.status === 401) {
          localStorage.removeItem("authToken");
          window.location.href = "/login";
          return;
        }
        const errorData = await response.json().catch(() => ({}));
        onError(errorData.detail || `Error ${response.status}`);
        return;
      }

      const responseSessionId = response.headers.get("X-Session-Id");
      if (responseSessionId && onSessionId) {
        onSessionId(responseSessionId);
      }

      const reader = response.body?.getReader();
      if (!reader) {
        onError("No response stream");
        return;
      }

      const decoder = new TextDecoder();
      const isSSE = response.headers.get("content-type")?.includes("text/event-stream");
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        if (isSSE) {
          buffer += decoder.decode(value, { stream: true });
          const events = buffer.split("\n\n");
          // Keep the last partial event in the buffer
          buffer = events.pop() || "";
          for (const evt of events) {
            const dataLines = evt
              .split("\n")
              .filter((line) => line.startsWith("data:"))
              .map((line) => line.replace(/^data:\s?/, ""));
            if (dataLines.length > 0) {
              onChunk(dataLines.join("\n"));
            }
          }
        } else {
          // Emit each network chunk immediately — no buffering
          const chunk = decoder.decode(value, { stream: true });
          if (chunk) onChunk(chunk);
        }
      }

      // Flush any remaining SSE buffer
      if (isSSE && buffer) {
        const dataLines = buffer
          .split("\n")
          .filter((line) => line.startsWith("data:"))
          .map((line) => line.replace(/^data:\s?/, ""));
        if (dataLines.length > 0) onChunk(dataLines.join("\n"));
      }

      onDone();
    } catch (err: any) {
      onError(err.message || "Stream failed");
    }
  },

  getChatHistory: async () => {
    const response = await api.get<GlobalChatHistoryResponse>("/get-chat-history");
    return { ...response, data: normalizeHistoryResponse(response.data) };
  },

  // Optional backend endpoint (to be implemented server-side):
  // DELETE /chat-sessions/:sessionId
  deleteChatSession: (sessionId: string) => api.delete(`/chat-sessions/${sessionId}`),
};

export const healthApi = {
  check: () => api.get("/health"),
};

export default api;
