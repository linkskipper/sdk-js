import { ApiError, NetworkError, apiErrorFrom } from "./errors.js";
import type { ErrorCode, ProblemDetails, RetryConfig } from "./types.js";
import { ERROR_CODES } from "./types.js";

export interface HttpRequest {
  method: "GET" | "POST";
  path: string;
  body?: unknown;
  headers?: Record<string, string>;
  signal?: AbortSignal;
}

export interface HttpResponse<T> {
  status: number;
  data: T;
  retryAfter: number | null;
}

const ERROR_CODE_SET = new Set<string>(ERROR_CODES);

function isErrorCode(value: unknown): value is ErrorCode {
  return typeof value === "string" && ERROR_CODE_SET.has(value);
}

function parseRetryAfter(header: string | null): number | null {
  if (header === null) return null;
  const seconds = Number(header);
  if (Number.isFinite(seconds)) return Math.max(0, seconds);
  const date = Date.parse(header);
  if (Number.isFinite(date)) return Math.max(0, Math.ceil((date - Date.now()) / 1000));
  return null;
}

function isRetriableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(signal.reason ?? new DOMException("Aborted", "AbortError"));
      return;
    }
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    const onAbort = (): void => {
      clearTimeout(timer);
      reject(signal?.reason ?? new DOMException("Aborted", "AbortError"));
    };
    signal?.addEventListener("abort", onAbort, { once: true });
  });
}

export class HttpClient {
  private readonly baseUrl: string;
  private readonly apiKey: string;
  private readonly timeoutMs: number;
  private readonly retry: RetryConfig;
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly userAgent: string;

  constructor(config: {
    baseUrl: string;
    apiKey: string;
    timeoutMs: number;
    retry: RetryConfig;
    fetchImpl: typeof globalThis.fetch;
    userAgent: string;
  }) {
    this.baseUrl = config.baseUrl.replace(/\/+$/, "");
    this.apiKey = config.apiKey;
    this.timeoutMs = config.timeoutMs;
    this.retry = config.retry;
    this.fetchImpl = config.fetchImpl;
    this.userAgent = config.userAgent;
  }

  async request<T>(req: HttpRequest): Promise<HttpResponse<T>> {
    let attempt = 0;
    let lastError: unknown;
    for (;;) {
      attempt += 1;
      try {
        const response = await this.send(req);
        if (response.ok || !isRetriableStatus(response.status)) {
          return await this.toResult<T>(response);
        }
        const retryAfter = parseRetryAfter(response.headers.get("retry-after"));
        if (attempt >= this.retry.maxAttempts) {
          return await this.toResult<T>(response);
        }
        await this.backoff(attempt, retryAfter, req.signal);
        continue;
      } catch (error) {
        if (error instanceof ApiError) throw error;
        if (isAbort(error) && req.signal?.aborted) throw error;
        lastError = error;
        if (attempt >= this.retry.maxAttempts) {
          throw new NetworkError(
            `Request to ${req.path} failed after ${attempt} attempt(s).`,
            error,
          );
        }
        await this.backoff(attempt, null, req.signal);
      }
    }
    throw new NetworkError(`Request to ${req.path} failed.`, lastError);
  }

  private async send(req: HttpRequest): Promise<Response> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(new Error("Request timeout")), this.timeoutMs);
    const onParentAbort = (): void => controller.abort(req.signal?.reason);
    if (req.signal) {
      if (req.signal.aborted) controller.abort(req.signal.reason);
      else req.signal.addEventListener("abort", onParentAbort, { once: true });
    }
    const headers: Record<string, string> = {
      authorization: `Bearer ${this.apiKey}`,
      accept: "application/json, application/problem+json",
      "user-agent": this.userAgent,
      ...req.headers,
    };
    if (req.body !== undefined) headers["content-type"] = "application/json";
    try {
      return await this.fetchImpl(`${this.baseUrl}${req.path}`, {
        method: req.method,
        headers,
        body: req.body === undefined ? undefined : JSON.stringify(req.body),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
      req.signal?.removeEventListener("abort", onParentAbort);
    }
  }

  private async toResult<T>(response: Response): Promise<HttpResponse<T>> {
    const retryAfter = parseRetryAfter(response.headers.get("retry-after"));
    const text = await response.text();
    const payload = text.length === 0 ? null : safeJson(text);
    if (response.ok) {
      return { status: response.status, data: payload as T, retryAfter };
    }
    throw apiErrorFrom(this.toProblem(response.status, payload, retryAfter));
  }

  private toProblem(
    status: number,
    payload: unknown,
    retryAfter: number | null,
  ): ProblemDetails {
    const body = isRecord(payload) ? payload : {};
    const code = isErrorCode(body.code) ? body.code : fallbackCode(status);
    return {
      type: typeof body.type === "string" ? body.type : "about:blank",
      title: typeof body.title === "string" ? body.title : titleFor(code),
      status: typeof body.status === "number" ? body.status : status,
      code,
      detail: typeof body.detail === "string" ? body.detail : titleFor(code),
      balance: typeof body.balance === "number" ? body.balance : null,
      retryAfter,
    };
  }

  private async backoff(
    attempt: number,
    retryAfter: number | null,
    signal?: AbortSignal,
  ): Promise<void> {
    if (retryAfter !== null) {
      await delay(retryAfter * 1000, signal);
      return;
    }
    const base = this.retry.initialDelayMs * this.retry.backoffFactor ** (attempt - 1);
    const capped = Math.min(base, this.retry.maxDelayMs);
    const jitter = capped * 0.5 + Math.random() * capped * 0.5;
    await delay(jitter, signal);
  }
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === "AbortError";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return { detail: text };
  }
}

const STATUS_CODE_FALLBACK: Record<number, ErrorCode> = {
  400: "invalid_request",
  401: "invalid_key",
  402: "out_of_credits",
  403: "forbidden_scope",
  404: "not_found",
  410: "link_removed",
  422: "unsupported_link",
  429: "rate_limited",
  502: "resolve_failed",
  503: "provider_down",
};

function fallbackCode(status: number): ErrorCode {
  return STATUS_CODE_FALLBACK[status] ?? "resolve_failed";
}

const TITLE_BY_CODE: Record<ErrorCode, string> = {
  invalid_request: "Invalid request",
  invalid_key: "Invalid API key",
  forbidden_scope: "Forbidden scope",
  unsupported_link: "Unsupported link",
  link_removed: "Link removed",
  rate_limited: "Rate limited",
  quota_exceeded: "Daily quota exceeded",
  out_of_credits: "Out of credits",
  provider_down: "Provider unavailable",
  resolve_failed: "Resolve failed",
  not_found: "Not found",
};

function titleFor(code: ErrorCode): string {
  return TITLE_BY_CODE[code];
}
