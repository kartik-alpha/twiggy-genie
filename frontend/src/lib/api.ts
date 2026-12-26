export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8000";

const TOKEN_KEY = "twiggy_genie_token";

export function getStoredToken(): string | null {
  if (typeof window === "undefined") return null;
  return localStorage.getItem(TOKEN_KEY);
}

export function setStoredToken(token: string | null): void {
  if (typeof window === "undefined") return;
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export class ApiError extends Error {
  code: string;
  status: number;
  details: Record<string, unknown>;

  constructor(message: string, code = "API_ERROR", status = 400, details: Record<string, unknown> = {}) {
    super(message);
    this.code = code;
    this.status = status;
    this.details = details;
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
  token?: string | null
): Promise<T> {
  const auth = token ?? getStoredToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (auth) {
    headers["Authorization"] = `Bearer ${auth}`;
  }

  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers,
    cache: "no-store",
  });

  const contentType = res.headers.get("content-type") || "";
  const body = contentType.includes("application/json") ? await res.json() : await res.text();

  if (!res.ok) {
    const errObj = typeof body === "object" && body !== null ? body : {};
    throw new ApiError(
      (errObj as { message?: string; detail?: string }).message ||
        (errObj as { detail?: string }).detail ||
        `Request failed (${res.status})`,
      (errObj as { error_code?: string }).error_code || `HTTP_${res.status}`,
      res.status,
      ((errObj as { details?: Record<string, unknown> }).details || {})
    );
  }
  return body as T;
}

export interface StreamEvent {
  event: string;
  data: Record<string, unknown>;
}

export async function streamGenieChat(
  payload: {
    conversation_id?: string | null;
    message: string;
    confirm_action?: { type: string; confirmation_id: string };
  },
  onEvent: (ev: StreamEvent) => void,
  token?: string | null
): Promise<void> {
  const auth = token ?? getStoredToken();
  const res = await fetch(`${API_BASE}/api/chat/stream`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
    },
    body: JSON.stringify(payload),
  });

  if (!res.ok || !res.body) {
    const txt = await res.text().catch(() => "");
    throw new ApiError(txt || `Stream failed (${res.status})`, "STREAM_ERROR", res.status);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });

    const parts = buffer.split("\n\n");
    buffer = parts.pop() || "";

    for (const block of parts) {
      let eventName = "message";
      let dataStr = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) {
          eventName = line.slice(6).trim();
        } else if (line.startsWith("data:")) {
          dataStr += line.slice(5).trim();
        }
      }
      if (!dataStr) continue;
      try {
        onEvent({ event: eventName, data: JSON.parse(dataStr) });
      } catch {
        // ignore malformed chunk
      }
    }
  }
}
