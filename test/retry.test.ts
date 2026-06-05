import { describe, expect, it } from "vitest";
import { LinkSkipper, NetworkError } from "../src/index.js";
import { mockFetch } from "./helpers.js";

const FAST_RETRY = { maxAttempts: 3, initialDelayMs: 1, maxDelayMs: 2, backoffFactor: 2 };

describe("retry and backoff", () => {
  it("retries 5xx responses and succeeds on a later attempt", async () => {
    const { fetch, calls } = mockFetch([
      { status: 503, body: { code: "provider_down", title: "x", status: 503, detail: "down", type: "x" } },
      { status: 502, body: { code: "resolve_failed", title: "x", status: 502, detail: "boom", type: "x" } },
      { status: 200, body: { telegram_id: 1, balance: 0, subscription_until: null, providers: [] } },
    ]);
    const client = new LinkSkipper({ apiKey: "sk", fetch, retry: FAST_RETRY });

    const account = await client.account();

    expect(account.telegramId).toBe(1);
    expect(calls).toHaveLength(3);
  });

  it("retries on network errors then surfaces NetworkError after exhausting attempts", async () => {
    const { fetch, calls } = mockFetch([
      { status: 0, reject: new TypeError("fetch failed") },
      { status: 0, reject: new TypeError("fetch failed") },
      { status: 0, reject: new TypeError("fetch failed") },
    ]);
    const client = new LinkSkipper({ apiKey: "sk", fetch, retry: FAST_RETRY });

    const error = await client.account().catch((e) => e);

    expect(error).toBeInstanceOf(NetworkError);
    expect((error as NetworkError).cause).toBeInstanceOf(TypeError);
    expect(calls).toHaveLength(3);
  });

  it("does not retry non-429 4xx responses", async () => {
    const { fetch, calls } = mockFetch([
      { status: 400, body: { code: "invalid_request", title: "x", status: 400, detail: "bad", type: "x" } },
    ]);
    const client = new LinkSkipper({ apiKey: "sk", fetch, retry: FAST_RETRY });

    await client.resolve("https://exe.io/a").catch((e) => e);

    expect(calls).toHaveLength(1);
  });

  it("retries 429 respecting the bounded attempt count", async () => {
    const rateLimited = {
      status: 429,
      headers: { "retry-after": "0" },
      body: { code: "rate_limited", title: "x", status: 429, detail: "slow", type: "x" },
    };
    const { fetch, calls } = mockFetch([rateLimited, rateLimited, rateLimited]);
    const client = new LinkSkipper({ apiKey: "sk", fetch, retry: FAST_RETRY });

    await client.account().catch((e) => e);

    expect(calls).toHaveLength(3);
  });
});
