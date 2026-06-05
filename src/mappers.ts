import type {
  Account,
  AccountProvider,
  Job,
  JobStatus,
  ProviderEntry,
  ProviderTier,
  ResolveResult,
  ResolveStatus,
} from "./types.js";

interface RawResolve {
  job_id: string | null;
  status: ResolveStatus;
  url?: string;
  target_url?: string;
  provider?: string;
  tier?: ProviderTier;
  credits_charged?: number;
  cached?: boolean;
  balance?: number | null;
  queue_position?: number;
  poll_url?: string;
}

interface RawJob {
  job_id: string;
  status: JobStatus;
  target_url?: string;
  provider?: string;
  tier?: ProviderTier;
  error?: string;
  credits_charged?: number;
  balance?: number | null;
}

interface RawAccountProvider {
  provider: string;
  label: string;
  tier: ProviderTier;
}

interface RawAccount {
  telegram_id: number;
  balance: number;
  subscription_until: string | null;
  providers: RawAccountProvider[];
}

interface RawProviderEntry {
  provider: string;
  label: string;
  hosts: string[];
  tier: ProviderTier;
  latency: string;
}

interface RawProviders {
  providers: RawProviderEntry[];
}

export function toResolveResult(raw: RawResolve): ResolveResult {
  return {
    jobId: raw.job_id,
    status: raw.status,
    url: raw.url,
    targetUrl: raw.target_url,
    provider: raw.provider,
    tier: raw.tier,
    creditsCharged: raw.credits_charged,
    cached: raw.cached,
    balance: raw.balance,
    queuePosition: raw.queue_position,
    pollUrl: raw.poll_url,
  };
}

export function toJob(raw: RawJob): Job {
  return {
    jobId: raw.job_id,
    status: raw.status,
    targetUrl: raw.target_url,
    provider: raw.provider,
    tier: raw.tier,
    error: raw.error,
    creditsCharged: raw.credits_charged,
    balance: raw.balance,
  };
}

export function toAccount(raw: RawAccount): Account {
  return {
    telegramId: raw.telegram_id,
    balance: raw.balance,
    subscriptionUntil: raw.subscription_until,
    providers: raw.providers.map(toAccountProvider),
  };
}

function toAccountProvider(raw: RawAccountProvider): AccountProvider {
  return { provider: raw.provider, label: raw.label, tier: raw.tier };
}

export function toProviders(raw: RawProviders): ProviderEntry[] {
  return raw.providers.map((entry) => ({
    provider: entry.provider,
    label: entry.label,
    hosts: entry.hosts,
    tier: entry.tier,
    latency: entry.latency,
  }));
}
