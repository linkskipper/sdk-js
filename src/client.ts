import { JobFailedError, LinkSkipperError, TimeoutError } from "./errors.js";
import { HttpClient } from "./http.js";
import { toAccount, toJob, toProviders, toResolveResult } from "./mappers.js";
import type {
  Account,
  ClientOptions,
  Job,
  ProviderEntry,
  ResolveAndWaitOptions,
  ResolveOptions,
  ResolveResult,
  ResolvedLink,
  RetryConfig,
} from "./types.js";

const DEFAULT_BASE_URL = "https://api.linkskipper.app";
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_POLL_INTERVAL_MS = 2_000;
const DEFAULT_MAX_WAIT_MS = 120_000;
const DEFAULT_USER_AGENT = "linkskipper-sdk-js/0.1.0";

const DEFAULT_RETRY: RetryConfig = {
  maxAttempts: 3,
  initialDelayMs: 500,
  maxDelayMs: 8_000,
  backoffFactor: 2,
};

const TERMINAL_STATUSES = new Set<Job["status"]>(["done", "failed", "invalid"]);

export class LinkSkipper {
  private readonly http: HttpClient;
  private readonly pollIntervalMs: number;
  private readonly maxWaitMs: number;

  constructor(options: ClientOptions) {
    if (!options.apiKey) {
      throw new LinkSkipperError("An apiKey is required to construct the client.");
    }
    const retry: RetryConfig = { ...DEFAULT_RETRY, ...options.retry };
    const fetchImpl = options.fetch ?? globalThis.fetch;
    if (typeof fetchImpl !== "function") {
      throw new LinkSkipperError(
        "No fetch implementation found. Use Node 18+, a browser, or pass options.fetch.",
      );
    }
    this.http = new HttpClient({
      baseUrl: options.baseUrl ?? DEFAULT_BASE_URL,
      apiKey: options.apiKey,
      timeoutMs: options.timeoutMs ?? DEFAULT_TIMEOUT_MS,
      retry,
      fetchImpl,
      userAgent: options.userAgent ?? DEFAULT_USER_AGENT,
    });
    this.pollIntervalMs = options.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
    this.maxWaitMs = options.maxWaitMs ?? DEFAULT_MAX_WAIT_MS;
  }

  async resolve(url: string, options: ResolveOptions = {}): Promise<ResolveResult> {
    const headers =
      options.idempotencyKey === undefined
        ? undefined
        : { "idempotency-key": options.idempotencyKey };
    const response = await this.http.request<Parameters<typeof toResolveResult>[0]>({
      method: "POST",
      path: "/v1/resolve",
      body: { url },
      headers,
    });
    return toResolveResult(response.data);
  }

  async getJob(jobId: string, signal?: AbortSignal): Promise<Job> {
    const response = await this.http.request<Parameters<typeof toJob>[0]>({
      method: "GET",
      path: `/v1/jobs/${encodeURIComponent(jobId)}`,
      ...(signal ? { signal } : {}),
    });
    return toJob(response.data);
  }

  async account(): Promise<Account> {
    const response = await this.http.request<Parameters<typeof toAccount>[0]>({
      method: "GET",
      path: "/v1/account",
    });
    return toAccount(response.data);
  }

  async providers(): Promise<ProviderEntry[]> {
    const response = await this.http.request<Parameters<typeof toProviders>[0]>({
      method: "GET",
      path: "/v1/providers",
    });
    return toProviders(response.data);
  }

  async resolveAndWait(
    url: string,
    options: ResolveAndWaitOptions = {},
  ): Promise<ResolvedLink> {
    const started = resolveOptions(options);
    const initial = await this.resolve(url, started);

    if (initial.status === "done") {
      return resolvedFromResolve(initial);
    }
    if (initial.jobId === null) {
      throw new LinkSkipperError("The API queued a job without returning a job_id.");
    }

    const deadline = Date.now() + (options.maxWaitMs ?? this.maxWaitMs);
    const interval = options.pollIntervalMs ?? this.pollIntervalMs;
    let jobId = initial.jobId;

    for (;;) {
      const remaining = deadline - Date.now();
      if (remaining <= 0) {
        throw new TimeoutError(jobId, options.maxWaitMs ?? this.maxWaitMs);
      }
      await sleep(Math.min(interval, remaining), options.signal);
      const job = await this.getJob(jobId, options.signal);
      jobId = job.jobId;
      if (!TERMINAL_STATUSES.has(job.status)) {
        continue;
      }
      if (job.status === "done") {
        return resolvedFromJob(job);
      }
      throw new JobFailedError(job);
    }
  }
}

function resolveOptions(options: ResolveAndWaitOptions): ResolveOptions {
  return options.idempotencyKey === undefined
    ? {}
    : { idempotencyKey: options.idempotencyKey };
}

function resolvedFromResolve(result: ResolveResult): ResolvedLink {
  if (result.targetUrl === undefined) {
    throw new LinkSkipperError("Resolve reported done without a target_url.");
  }
  return {
    jobId: result.jobId,
    targetUrl: result.targetUrl,
    provider: result.provider,
    tier: result.tier,
    creditsCharged: result.creditsCharged ?? 0,
    balance: result.balance ?? null,
    cached: result.cached ?? false,
  };
}

function resolvedFromJob(job: Job): ResolvedLink {
  if (job.targetUrl === undefined) {
    throw new LinkSkipperError(`Job ${job.jobId} is done but has no target_url.`);
  }
  return {
    jobId: job.jobId,
    targetUrl: job.targetUrl,
    provider: job.provider,
    tier: job.tier,
    creditsCharged: job.creditsCharged ?? 0,
    balance: job.balance ?? null,
    cached: false,
  };
}

function sleep(ms: number, signal?: AbortSignal): Promise<void> {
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
