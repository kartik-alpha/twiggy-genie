export const API_BASE =
  process.env.NEXT_PUBLIC_API_URL?.replace(/\/$/, "") || "http://localhost:8000";

const TOKEN_KEY = "twiggy_genie_token";
const API_OVERRIDE_KEY = "twiggy_genie_api_base";

export function isLocalhostUrl(url: string): boolean {
  try {
    const u = new URL(url);
    return u.hostname === "localhost" || u.hostname === "127.0.0.1";
  } catch {
    return false;
  }
}

export function normalizeBackendUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, "");
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Enter a valid URL starting with https:// (or http://localhost:8000).");
  }
  const isLocal = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLocal)) {
    throw new Error("Remote backend URLs must use https:// (http:// is allowed only for localhost).");
  }
  return `${parsed.origin}${parsed.pathname.replace(/\/+$/, "")}`;
}

export function getApiBase(): string {
  if (typeof window !== "undefined") {
    const saved = localStorage.getItem(API_OVERRIDE_KEY);
    if (saved) return saved.replace(/\/+$/, "");
  }
  return API_BASE;
}

export function hasCustomApiBase(): boolean {
  if (typeof window === "undefined") return false;
  return Boolean(localStorage.getItem(API_OVERRIDE_KEY));
}

export function setApiBase(url: string | null): void {
  if (typeof window === "undefined") return;
  if (!url) {
    localStorage.removeItem(API_OVERRIDE_KEY);
    return;
  }
  localStorage.setItem(API_OVERRIDE_KEY, normalizeBackendUrl(url));
}

export interface BackendHealth {
  ok: boolean;
  service?: string;
  version?: string;
  restaurants?: number;
  dishes?: number;
  mcp_endpoint?: string;
}

export async function checkBackendHealth(baseUrl?: string): Promise<BackendHealth> {
  const target = (baseUrl ? normalizeBackendUrl(baseUrl) : getApiBase()).replace(/\/+$/, "");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch(`${target}/health`, {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) {
      throw new Error(`Health check returned HTTP ${res.status}`);
    }
    const data = (await res.json()) as BackendHealth;
    if (!data?.ok) {
      throw new Error("Backend health response was not ok.");
    }
    return data;
  } catch (err) {
    if (err instanceof Error && err.name === "AbortError") {
      throw new Error(`Timed out reaching backend at ${target}/health.`);
    }
    throw new Error(formatUnreachableMessage(target));
  } finally {
    clearTimeout(timer);
  }
}

export function formatUnreachableMessage(target?: string): string {
  const base = target || getApiBase();
  const isRemotePage =
    typeof window !== "undefined" && !isLocalhostUrl(window.location.origin);
  if (isRemotePage && isLocalhostUrl(base)) {
    return `Cannot reach backend at ${base}. This Netlify site hosts the Next.js frontend only — deploy the FastAPI + /mcp backend (Render via render.yaml or Railway), set NEXT_PUBLIC_API_URL in Netlify and redeploy, or connect a live HTTPS backend URL below.`;
  }
  return `Cannot reach the Twiggy Genie backend at ${base}. Verify the FastAPI server is running, CORS ALLOWED_ORIGINS allows this origin, and the URL is correct.`;
}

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
  const base = getApiBase();
  const auth = token ?? getStoredToken();
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...(options.headers as Record<string, string> | undefined),
  };
  if (auth) {
    headers["Authorization"] = `Bearer ${auth}`;
  }

  let res: Response;
  try {
    res = await fetch(`${base}${path}`, {
      ...options,
      headers,
      cache: "no-store",
    });
  } catch {
    throw new ApiError(formatUnreachableMessage(base), "BACKEND_UNREACHABLE", 0);
  }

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
  const base = getApiBase();
  const auth = token ?? getStoredToken();
  let res: Response;
  try {
    res = await fetch(`${base}/api/chat/stream`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(auth ? { Authorization: `Bearer ${auth}` } : {}),
      },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new ApiError(formatUnreachableMessage(base), "BACKEND_UNREACHABLE", 0);
  }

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
