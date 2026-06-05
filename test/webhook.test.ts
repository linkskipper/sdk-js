import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { WebhookVerificationError, verifyWebhook } from "../src/index.js";
import type { WebhookEvent } from "../src/index.js";

const SECRET = "whsec_test_3f0c1b8a";

const PAYLOAD: WebhookEvent = {
  event: "resolve.done",
  created_at: "2026-06-05T12:00:00.000Z",
  job_id: "job_abc123",
  status: "done",
  target_url: "https://destination.example/landing",
  provider: "exe",
  tier: "standard",
  error: null,
  credits_charged: 1,
  balance: 42,
};

function sign(body: string, secret: string, timestampSeconds: number): string {
  const digest = createHmac("sha256", secret).update(`${timestampSeconds}.${body}`, "utf8").digest("hex");
  return `t=${timestampSeconds},v1=${digest}`;
}

describe("verifyWebhook", () => {
  it("returns the parsed event for a valid signature", () => {
    const body = JSON.stringify(PAYLOAD);
    const header = sign(body, SECRET, Math.floor(Date.now() / 1000));

    const event = verifyWebhook(body, header, SECRET);

    expect(event).toEqual(PAYLOAD);
    expect(event.event).toBe("resolve.done");
    expect(event.job_id).toBe("job_abc123");
  });

  it("throws when the body has been tampered with", () => {
    const body = JSON.stringify(PAYLOAD);
    const header = sign(body, SECRET, Math.floor(Date.now() / 1000));
    const tampered = body.replace("destination.example", "attacker.example");

    expect(() => verifyWebhook(tampered, header, SECRET)).toThrow(WebhookVerificationError);
  });

  it("throws when verified with the wrong secret", () => {
    const body = JSON.stringify(PAYLOAD);
    const header = sign(body, SECRET, Math.floor(Date.now() / 1000));

    expect(() => verifyWebhook(body, header, "whsec_wrong_secret")).toThrow(WebhookVerificationError);
  });

  it("throws when the timestamp is older than the tolerance", () => {
    const body = JSON.stringify(PAYLOAD);
    const stale = Math.floor(Date.now() / 1000) - 600;
    const header = sign(body, SECRET, stale);

    expect(() => verifyWebhook(body, header, SECRET, 300)).toThrow(WebhookVerificationError);
  });

  it("accepts a stale timestamp when the tolerance is widened", () => {
    const body = JSON.stringify(PAYLOAD);
    const stale = Math.floor(Date.now() / 1000) - 600;
    const header = sign(body, SECRET, stale);

    expect(verifyWebhook(body, header, SECRET, 1200)).toEqual(PAYLOAD);
  });

  it("throws when the signature header is malformed", () => {
    const body = JSON.stringify(PAYLOAD);

    expect(() => verifyWebhook(body, "not-a-signature", SECRET)).toThrow(WebhookVerificationError);
  });

  it("throws when the version field is absent from the header", () => {
    const body = JSON.stringify(PAYLOAD);

    expect(() => verifyWebhook(body, `t=${Math.floor(Date.now() / 1000)}`, SECRET)).toThrow(
      WebhookVerificationError,
    );
  });
});
