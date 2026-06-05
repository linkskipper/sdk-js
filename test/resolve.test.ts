import { describe, expect, it } from "vitest";
import { LinkSkipper } from "../src/index.js";
import { mockFetch } from "./helpers.js";

describe("resolve", () => {
  it("returns an inline done result on a cache hit", async () => {
    const { fetch, calls } = mockFetch([
      {
        status: 200,
        body: {
          job_id: null,
          status: "done",
          url: "https://exe.io/abc",
          target_url: "https://example.com/target",
          provider: "exe",
          tier: "premium",
          credits_charged: 1,
          cached: true,
          balance: 99,
        },
      },
    ]);
    const client = new LinkSkipper({ apiKey: "sk_test", fetch });

    const result = await client.resolve("https://exe.io/abc");

    expect(result.status).toBe("done");
    expect(result.jobId).toBeNull();
    expect(result.targetUrl).toBe("https://example.com/target");
    expect(result.provider).toBe("exe");
    expect(result.tier).toBe("premium");
    expect(result.cached).toBe(true);
    expect(result.balance).toBe(99);
    expect(calls[0]?.method).toBe("POST");
    expect(calls[0]?.url).toBe("https://api.linkskipper.app/v1/resolve");
    expect(calls[0]?.headers.get("authorization")).toBe("Bearer sk_test");
    expect(calls[0]?.body).toEqual({ url: "https://exe.io/abc" });
  });

  it("returns a queued result with poll metadata on a cache miss", async () => {
    const { fetch } = mockFetch([
      {
        status: 202,
        body: {
          job_id: "11111111-1111-1111-1111-111111111111",
          status: "queued",
          queue_position: 3,
          poll_url: "/v1/jobs/11111111-1111-1111-1111-111111111111",
        },
      },
    ]);
    const client = new LinkSkipper({ apiKey: "sk_test", fetch });

    const result = await client.resolve("https://cuty.io/xyz");

    expect(result.status).toBe("queued");
    expect(result.jobId).toBe("11111111-1111-1111-1111-111111111111");
    expect(result.queuePosition).toBe(3);
    expect(result.pollUrl).toBe("/v1/jobs/11111111-1111-1111-1111-111111111111");
  });

  it("forwards the idempotency key as a header", async () => {
    const { fetch, calls } = mockFetch([
      { status: 202, body: { job_id: "abc", status: "queued" } },
    ]);
    const client = new LinkSkipper({ apiKey: "sk_test", fetch });

    await client.resolve("https://exe.io/abc", { idempotencyKey: "key-123" });

    expect(calls[0]?.headers.get("idempotency-key")).toBe("key-123");
  });

  it("trims a trailing slash from a custom base URL", async () => {
    const { fetch, calls } = mockFetch([
      { status: 200, body: { job_id: null, status: "done", target_url: "https://t" } },
    ]);
    const client = new LinkSkipper({
      apiKey: "sk_test",
      baseUrl: "https://api.example.test/",
      fetch,
    });

    await client.resolve("https://exe.io/abc");

    expect(calls[0]?.url).toBe("https://api.example.test/v1/resolve");
  });
});

describe("account and providers", () => {
  it("maps the account payload to camelCase", async () => {
    const { fetch, calls } = mockFetch([
      {
        status: 200,
        body: {
          telegram_id: 555,
          balance: 42,
          subscription_until: "2026-12-31T00:00:00.000Z",
          providers: [{ provider: "exe", label: "exe.io", tier: "premium" }],
        },
      },
    ]);
    const client = new LinkSkipper({ apiKey: "sk_test", fetch });

    const account = await client.account();

    expect(account.telegramId).toBe(555);
    expect(account.balance).toBe(42);
    expect(account.subscriptionUntil).toBe("2026-12-31T00:00:00.000Z");
    expect(account.providers[0]).toEqual({ provider: "exe", label: "exe.io", tier: "premium" });
    expect(calls[0]?.method).toBe("GET");
    expect(calls[0]?.url).toBe("https://api.linkskipper.app/v1/account");
  });

  it("maps the providers payload", async () => {
    const { fetch } = mockFetch([
      {
        status: 200,
        body: {
          providers: [
            {
              provider: "exe",
              label: "exe.io",
              hosts: ["exe.io"],
              tier: "premium",
              latency: "15-25s, best-effort",
            },
          ],
        },
      },
    ]);
    const client = new LinkSkipper({ apiKey: "sk_test", fetch });

    const providers = await client.providers();

    expect(providers).toHaveLength(1);
    expect(providers[0]?.hosts).toEqual(["exe.io"]);
    expect(providers[0]?.latency).toBe("15-25s, best-effort");
  });
});
