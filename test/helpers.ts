import { vi } from "vitest";

export interface MockResponseSpec {
  status: number;
  body?: unknown;
  headers?: Record<string, string>;
  text?: string;
  reject?: unknown;
}

export function jsonResponse(spec: MockResponseSpec): Response {
  const headers = new Headers(spec.headers ?? {});
  const text =
    spec.text !== undefined
      ? spec.text
      : spec.body === undefined
        ? ""
        : JSON.stringify(spec.body);
  return new Response(text, { status: spec.status, headers });
}

export interface RecordedCall {
  url: string;
  method: string;
  headers: Headers;
  body: unknown;
}

export function mockFetch(
  queue: MockResponseSpec[],
  repeatLast = false,
): {
  fetch: typeof globalThis.fetch;
  calls: RecordedCall[];
} {
  const calls: RecordedCall[] = [];
  const responses = [...queue];
  const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers ?? {});
    const rawBody = init?.body;
    calls.push({
      url: String(input),
      method: init?.method ?? "GET",
      headers,
      body: typeof rawBody === "string" ? JSON.parse(rawBody) : rawBody,
    });
    const spec =
      responses.length > 1 || !repeatLast ? responses.shift() : responses[0];
    if (spec === undefined) {
      throw new Error(`Unexpected fetch call to ${String(input)}; mock queue is empty.`);
    }
    if (spec.reject !== undefined) {
      throw spec.reject;
    }
    return jsonResponse(spec);
  });
  return { fetch: fetchImpl as unknown as typeof globalThis.fetch, calls };
}
