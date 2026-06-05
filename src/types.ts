export const ERROR_CODES = [
  "invalid_request",
  "invalid_key",
  "forbidden_scope",
  "unsupported_link",
  "link_removed",
  "rate_limited",
  "quota_exceeded",
  "out_of_credits",
  "provider_down",
  "resolve_failed",
  "not_found",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export type ProviderTier = "standard" | "premium";

export type ResolveStatus = "done" | "queued";

export type JobStatus = "queued" | "running" | "done" | "failed" | "invalid";

export interface ResolveResult {
  jobId: string | null;
  status: ResolveStatus;
  url?: string;
  targetUrl?: string;
  provider?: string;
  tier?: ProviderTier;
  creditsCharged?: number;
  cached?: boolean;
  balance?: number | null;
  queuePosition?: number;
  pollUrl?: string;
}

export interface Job {
  jobId: string;
  status: JobStatus;
  targetUrl?: string;
  provider?: string;
  tier?: ProviderTier;
  error?: string;
  creditsCharged?: number;
  balance?: number | null;
}

export interface ResolvedLink {
  jobId: string | null;
  targetUrl: string;
  provider?: string;
  tier?: ProviderTier;
  creditsCharged: number;
  balance?: number | null;
  cached: boolean;
}

export interface AccountProvider {
  provider: string;
  label: string;
  tier: ProviderTier;
}

export interface Account {
  telegramId: number;
  balance: number;
  subscriptionUntil: string | null;
  providers: AccountProvider[];
}

export interface ProviderEntry {
  provider: string;
  label: string;
  hosts: string[];
  tier: ProviderTier;
  latency: string;
}

export interface ProblemDetails {
  type: string;
  title: string;
  status: number;
  code: ErrorCode;
  detail: string;
  balance?: number | null;
  retryAfter?: number | null;
}

export type WebhookEventName = "resolve.done" | "resolve.failed";

export interface WebhookPayload {
  event: WebhookEventName;
  created_at: string;
  job_id: string;
  status: JobStatus;
  target_url: string | null;
  provider: string | null;
  tier: ProviderTier | null;
  error: string | null;
  credits_charged: number;
  balance: number | null;
}

export type WebhookEvent = WebhookPayload;

export interface ResolveOptions {
  idempotencyKey?: string;
}

export interface ResolveAndWaitOptions extends ResolveOptions {
  pollIntervalMs?: number;
  maxWaitMs?: number;
  signal?: AbortSignal;
}

export interface RetryConfig {
  maxAttempts: number;
  initialDelayMs: number;
  maxDelayMs: number;
  backoffFactor: number;
}

export interface ClientOptions {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
  pollIntervalMs?: number;
  maxWaitMs?: number;
  retry?: Partial<RetryConfig>;
  fetch?: typeof globalThis.fetch;
  userAgent?: string;
}
