import type { CalypsoApiClient } from "./CalypsoApiClient.js";

/**
 * How the caller's Elephant plan stands: the month's answers, the storage,
 * the pace and the plans on offer. The API counts and decides all of it; the
 * answer is read as it came.
 */
export class KnowledgeUsage {
  constructor(private readonly api: CalypsoApiClient) {}

  /** Not an answer and not an upload: it is still answered at a limit. */
  read(): Promise<unknown> {
    return this.api.request<unknown>("/knowledge/usage", { method: "GET" });
  }
}
