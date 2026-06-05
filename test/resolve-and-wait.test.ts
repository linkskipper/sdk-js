import { describe, expect, it } from "vitest";
import { JobFailedError, LinkSkipper, TimeoutError } from "../src/index.js";
import { mockFetch } from "./helpers.js";

const JOB_ID = "22222222-2222-2222-2222-222222222222";

describe("resolveAndWait", () => {
  it("returns the resolved link inline on a cache hit without polling", async () => {
    const { fetch, calls } = mockFetch([
      {
        status: 200,
        body: {
          job_id: null,
          status: "done",
          target_url: "https://example.com/cached",
          provider: "shrinkme",
          tier: "standard",
          credits_charged: 0,
          cached: true,
          balance: 10,
        },
      },
    ]);
    const client = new LinkSkipper({ apiKey: "sk_test", fetch });

    const link = await client.resolveAndWait("https://shrinkme.io/a");

    expect(link.targetUrl).toBe("https://example.com/cached");
    expect(link.cached).toBe(true);
    expect(link.creditsCharged).toBe(0);
    expect(calls).toHaveLength(1);
  });

  it("polls a queued job until it is done", async () => {
    const { fetch, calls } = mockFetch([
      { status: 202, body: { job_id: JOB_ID, status: "queued", queue_position: 1, poll_url: `/v1/jobs/${JOB_ID}` } },
      { status: 200, body: { job_id: JOB_ID, status: "running", balance: 5 } },
      {
        status: 200,
        body: {
          job_id: JOB_ID,
          status: "done",
          target_url: "https://example.com/final",
          provider: "exe",
          tier: "premium",
          credits_charged: 1,
          balance: 4,
        },
      },
    ]);
    const client = new LinkSkipper({ apiKey: "sk_test", fetch, pollIntervalMs: 1 });

    const link = await client.resolveAndWait("https://exe.io/slow");

    expect(link.targetUrl).toBe("https://example.com/final");
    expect(link.provider).toBe("exe");
    expect(link.creditsCharged).toBe(1);
    expect(link.balance).toBe(4);
    expect(link.cached).toBe(false);
    expect(calls).toHaveLength(3);
    expect(calls[1]?.url).toBe(`https://api.linkskipper.app/v1/jobs/${JOB_ID}`);
    expect(calls[1]?.method).toBe("GET");
  });

  it("throws JobFailedError when a polled job fails", async () => {
    const { fetch } = mockFetch([
      { status: 202, body: { job_id: JOB_ID, status: "queued" } },
      { status: 200, body: { job_id: JOB_ID, status: "failed", error: "resolve_failed", credits_charged: 0 } },
    ]);
    const client = new LinkSkipper({ apiKey: "sk_test", fetch, pollIntervalMs: 1 });

    const error = await client.resolveAndWait("https://exe.io/bad").catch((e) => e);

    expect(error).toBeInstanceOf(JobFailedError);
    expect((error as JobFailedError).reason).toBe("resolve_failed");
    expect((error as JobFailedError).job.status).toBe("failed");
  });

  it("throws JobFailedError when a polled job is invalid", async () => {
    const { fetch } = mockFetch([
      { status: 202, body: { job_id: JOB_ID, status: "queued" } },
      { status: 200, body: { job_id: JOB_ID, status: "invalid", error: "unsupported_link" } },
    ]);
    const client = new LinkSkipper({ apiKey: "sk_test", fetch, pollIntervalMs: 1 });

    const error = await client.resolveAndWait("https://not-a-shortener/x").catch((e) => e);

    expect(error).toBeInstanceOf(JobFailedError);
    expect((error as JobFailedError).reason).toBe("unsupported_link");
  });

  it("throws TimeoutError when the job never reaches a terminal state", async () => {
    const { fetch } = mockFetch(
      [
        { status: 202, body: { job_id: JOB_ID, status: "queued" } },
        { status: 200, body: { job_id: JOB_ID, status: "running" } },
      ],
      true,
    );
    const client = new LinkSkipper({ apiKey: "sk_test", fetch, pollIntervalMs: 1 });

    const error = await client
      .resolveAndWait("https://exe.io/forever", { maxWaitMs: 15 })
      .catch((e) => e);

    expect(error).toBeInstanceOf(TimeoutError);
    expect((error as TimeoutError).jobId).toBe(JOB_ID);
    expect((error as TimeoutError).waitedMs).toBe(15);
  });
});
