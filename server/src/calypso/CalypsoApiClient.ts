import {
  type ApiErrorFacts,
  formatApiError,
  readApiErrorFacts,
  readResponseBody,
} from "./apiErrors.js";
import { type CalypsoApiConfig, requireApiKey } from "./CalypsoApiConfig.js";

export type CalypsoRequest = {
  readonly method: "GET" | "POST" | "PATCH";
  /** Sent as JSON when present. */
  readonly body?: unknown;
  /** Extra headers, e.g. `Idempotency-Key`. */
  readonly headers?: Readonly<Record<string, string>>;
  readonly signal?: AbortSignal;
};

/**
 * Authenticated JSON transport to the Calypso API for one caller.
 *
 * Every Calypso call goes through `request`, so the bearer header, the URL
 * rule and the error wording exist once instead of once per resource.
 */
export class CalypsoApiClient {
  constructor(readonly config: CalypsoApiConfig) {}

  /** Absolute URL for a path under the API base, e.g. `/knowledge/buckets`. */
  url(relativePath: string): string {
    const path = relativePath.replace(/^\//, "");
    return new URL(path, `${this.config.apiBaseUrl}/`).toString();
  }

  /** Performs the call and returns the parsed body; throws on a non-2xx. */
  async request<T>(relativePath: string, request: CalypsoRequest): Promise<T> {
    const response = await fetch(this.url(relativePath), {
      method: request.method,
      headers: this.headersFor(request),
      ...(request.body === undefined
        ? {}
        : { body: JSON.stringify(request.body) }),
      ...(request.signal ? { signal: request.signal } : {}),
    });
    const body = await readResponseBody(response);
    if (!response.ok) {
      throw new CalypsoApiError(
        response.status,
        formatApiError(response.status, body),
        readApiErrorFacts(body),
      );
    }
    return body as T;
  }

  private headersFor(request: CalypsoRequest): Record<string, string> {
    return {
      Authorization: `Bearer ${requireApiKey(this.config)}`,
      ...(request.body === undefined
        ? {}
        : { "Content-Type": "application/json" }),
      ...request.headers,
    };
  }
}

/**
 * A non-2xx answer from the Calypso API, with its status kept for callers
 * that branch on it. When the API typed its error, the code, its own sentence
 * and the facts it attached are kept too; the message is the one line it has
 * always been.
 */
export class CalypsoApiError extends Error {
  readonly code?: string;
  readonly apiMessage?: string;
  readonly details?: Readonly<Record<string, unknown>>;

  constructor(
    readonly status: number,
    message: string,
    facts: ApiErrorFacts = {},
  ) {
    super(message);
    this.name = "CalypsoApiError";
    this.code = facts.code;
    this.apiMessage = facts.apiMessage;
    this.details = facts.details;
  }
}
