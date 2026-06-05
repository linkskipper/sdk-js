import { describe, expect, it } from "vitest";
import {
  ApiError,
  InvalidKeyError,
  LinkSkipper,
  NotFoundError,
  OutOfCreditsError,
  RateLimitedError,
  UnsupportedLinkError,
} from "../src/index.js";
import { mockFetch } from "./helpers.js";

describe("error mapping", () => {
  it("maps invalid_key to InvalidKeyError with status and detail", async () => {
    const { fetch } = mockFetch([
      {
        status: 401,
        body: {
          type: "https://linkskipper.app/developers/docs#invalid_key",
          title: "Invalid API key",
          status: 401,
          code: "invalid_key",
          detail: "A valid API key is required.",
        },
      },
    ]);
    const client = new LinkSkipper({ apiKey: "bad", fetch });

    const error = await client.account().catch((e) => e);

    expect(error).toBeInstanceOf(InvalidKeyError);
    expect(error).toBeInstanceOf(ApiError);
    expect((error as ApiError).status).toBe(401);
    expect((error as ApiError).code).toBe("invalid_key");
    expect((error as ApiError).detail).toBe("A valid API key is required.");
  });

  it("maps unsupported_link to UnsupportedLinkError", async () => {
    const { fetch } = mockFetch([
      { status: 422, body: { title: "Unsupported link", status: 422, code: "unsupported_link", detail: "no", type: "x" } },
    ]);
    const client = new LinkSkipper({ apiKey: "sk", fetch });

    const error = await client.resolve("https://nope").catch((e) => e);

    expect(error).toBeInstanceOf(UnsupportedLinkError);
    expect((error as ApiError).code).toBe("unsupported_link");
  });

  it("maps not_found to NotFoundError", async () => {
    const { fetch } = mockFetch([
      { status: 404, body: { title: "Not found", status: 404, code: "not_found", detail: "gone", type: "x" } },
    ]);
    const client = new LinkSkipper({ apiKey: "sk", fetch });

    const error = await client.getJob("missing").catch((e) => e);

    expect(error).toBeInstanceOf(NotFoundError);
  });

  it("exposes balance from an out_of_credits problem", async () => {
    const { fetch } = mockFetch([
      {
        status: 402,
        body: { title: "Out of credits", status: 402, code: "out_of_credits", detail: "empty", type: "x", balance: 0 },
      },
    ]);
    const client = new LinkSkipper({ apiKey: "sk", fetch });

    const error = await client.resolve("https://exe.io/a").catch((e) => e);

    expect(error).toBeInstanceOf(OutOfCreditsError);
    expect((error as ApiError).balance).toBe(0);
  });

  it("reads retryAfter from the header on rate_limited", async () => {
    const { fetch } = mockFetch([
      {
        status: 429,
        headers: { "retry-after": "30" },
        body: { title: "Rate limited", status: 429, code: "rate_limited", detail: "slow down", type: "x" },
      },
    ]);
    const client = new LinkSkipper({
      apiKey: "sk",
      fetch,
      retry: { maxAttempts: 1, initialDelayMs: 1, maxDelayMs: 1, backoffFactor: 1 },
    });

    const error = await client.resolve("https://exe.io/a").catch((e) => e);

    expect(error).toBeInstanceOf(RateLimitedError);
    expect((error as ApiError).retryAfter).toBe(30);
  });

  it("derives a code from the HTTP status when the body omits one", async () => {
    const { fetch } = mockFetch([{ status: 403, body: { detail: "denied" } }]);
    const client = new LinkSkipper({ apiKey: "sk", fetch });

    const error = await client.providers().catch((e) => e);

    expect((error as ApiError).code).toBe("forbidden_scope");
    expect((error as ApiError).status).toBe(403);
  });
});
