import { createHmac, timingSafeEqual } from "node:crypto";
import { WebhookVerificationError } from "./errors.js";
import type { WebhookEvent } from "./types.js";

const SIGNATURE_VERSION = "v1";
const DEFAULT_TOLERANCE_SECONDS = 300;

interface ParsedSignature {
  timestamp: number;
  signature: string;
}

function parseSignatureHeader(header: string): ParsedSignature {
  let timestamp: number | undefined;
  let signature: string | undefined;
  for (const part of header.split(",")) {
    const index = part.indexOf("=");
    if (index === -1) {
      continue;
    }
    const key = part.slice(0, index).trim();
    const value = part.slice(index + 1).trim();
    if (key === "t") {
      const parsed = Number(value);
      if (Number.isInteger(parsed) && parsed > 0) {
        timestamp = parsed;
      }
    } else if (key === SIGNATURE_VERSION) {
      signature = value;
    }
  }
  if (timestamp === undefined || signature === undefined || signature.length === 0) {
    throw new WebhookVerificationError(
      `Malformed signature header; expected "t=<seconds>,${SIGNATURE_VERSION}=<hex>".`,
    );
  }
  return { timestamp, signature };
}

function timingSafeMatches(expected: string, actual: string): boolean {
  const expectedBuffer = Buffer.from(expected, "hex");
  const actualBuffer = Buffer.from(actual, "hex");
  if (expectedBuffer.length === 0 || expectedBuffer.length !== actualBuffer.length) {
    return false;
  }
  return timingSafeEqual(expectedBuffer, actualBuffer);
}

export function verifyWebhook(
  payload: string,
  signatureHeader: string,
  secret: string,
  toleranceSeconds: number = DEFAULT_TOLERANCE_SECONDS,
): WebhookEvent {
  const { timestamp, signature } = parseSignatureHeader(signatureHeader);

  const nowSeconds = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSeconds - timestamp) > toleranceSeconds) {
    throw new WebhookVerificationError(
      `Signature timestamp ${timestamp} is outside the ${toleranceSeconds}s tolerance.`,
    );
  }

  const expected = createHmac("sha256", secret).update(`${timestamp}.${payload}`, "utf8").digest("hex");
  if (!timingSafeMatches(expected, signature)) {
    throw new WebhookVerificationError("Signature mismatch; the payload or secret is invalid.");
  }

  return JSON.parse(payload) as WebhookEvent;
}
