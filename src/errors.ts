import type { ErrorCode, Job, ProblemDetails } from "./types.js";

export class LinkSkipperError extends Error {
  override readonly name: string = "LinkSkipperError";

  constructor(message: string) {
    super(message);
    Object.setPrototypeOf(this, new.target.prototype);
  }
}

export class ApiError extends LinkSkipperError {
  override readonly name: string = "ApiError";
  readonly status: number;
  readonly code: ErrorCode;
  readonly detail: string;
  readonly title: string;
  readonly type: string;
  readonly balance: number | null;
  readonly retryAfter: number | null;
  readonly problem: ProblemDetails;

  constructor(problem: ProblemDetails) {
    super(`${problem.title}: ${problem.detail}`);
    this.status = problem.status;
    this.code = problem.code;
    this.detail = problem.detail;
    this.title = problem.title;
    this.type = problem.type;
    this.balance = problem.balance ?? null;
    this.retryAfter = problem.retryAfter ?? null;
    this.problem = problem;
  }
}

export class InvalidRequestError extends ApiError {
  override readonly name = "InvalidRequestError";
}

export class InvalidKeyError extends ApiError {
  override readonly name = "InvalidKeyError";
}

export class ForbiddenScopeError extends ApiError {
  override readonly name = "ForbiddenScopeError";
}

export class UnsupportedLinkError extends ApiError {
  override readonly name = "UnsupportedLinkError";
}

export class LinkRemovedError extends ApiError {
  override readonly name = "LinkRemovedError";
}

export class RateLimitedError extends ApiError {
  override readonly name = "RateLimitedError";
}

export class QuotaExceededError extends ApiError {
  override readonly name = "QuotaExceededError";
}

export class OutOfCreditsError extends ApiError {
  override readonly name = "OutOfCreditsError";
}

export class ProviderDownError extends ApiError {
  override readonly name = "ProviderDownError";
}

export class ResolveFailedError extends ApiError {
  override readonly name = "ResolveFailedError";
}

export class NotFoundError extends ApiError {
  override readonly name = "NotFoundError";
}

const ERROR_CLASS_BY_CODE: Record<ErrorCode, new (p: ProblemDetails) => ApiError> = {
  invalid_request: InvalidRequestError,
  invalid_key: InvalidKeyError,
  forbidden_scope: ForbiddenScopeError,
  unsupported_link: UnsupportedLinkError,
  link_removed: LinkRemovedError,
  rate_limited: RateLimitedError,
  quota_exceeded: QuotaExceededError,
  out_of_credits: OutOfCreditsError,
  provider_down: ProviderDownError,
  resolve_failed: ResolveFailedError,
  not_found: NotFoundError,
};

export function apiErrorFrom(problem: ProblemDetails): ApiError {
  const ctor = ERROR_CLASS_BY_CODE[problem.code] ?? ApiError;
  return new ctor(problem);
}

export class TimeoutError extends LinkSkipperError {
  override readonly name = "TimeoutError";
  readonly jobId: string | null;
  readonly waitedMs: number;

  constructor(jobId: string | null, waitedMs: number) {
    super(
      jobId === null
        ? `Resolve timed out after ${waitedMs}ms.`
        : `Job ${jobId} did not finish within ${waitedMs}ms.`,
    );
    this.jobId = jobId;
    this.waitedMs = waitedMs;
  }
}

export class JobFailedError extends LinkSkipperError {
  override readonly name = "JobFailedError";
  readonly job: Job;
  readonly reason: string;

  constructor(job: Job) {
    super(
      job.status === "invalid"
        ? `Job ${job.jobId} is invalid: ${job.error ?? "unsupported_link"}.`
        : `Job ${job.jobId} failed: ${job.error ?? "resolve_failed"}.`,
    );
    this.job = job;
    this.reason = job.error ?? (job.status === "invalid" ? "unsupported_link" : "resolve_failed");
  }
}

export class NetworkError extends LinkSkipperError {
  override readonly name = "NetworkError";
  readonly cause: unknown;

  constructor(message: string, cause: unknown) {
    super(message);
    this.cause = cause;
  }
}

export class WebhookVerificationError extends LinkSkipperError {
  override readonly name = "WebhookVerificationError";

  constructor(message: string) {
    super(message);
  }
}
