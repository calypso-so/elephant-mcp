import type { CalypsoApiClient } from "./CalypsoApiClient.js";
import { asRecord } from "./coerce.js";

/**
 * What the team can connect and what it has connected, as the API sent it.
 * The entries are read field by field in the views, never passed through.
 */
export type StorageOverview = {
  /** False while connections are switched off for this deployment. */
  enabled: boolean;
  services: unknown[];
  connections: unknown[];
};

/**
 * The storage services a team can import from (Dropbox and the like).
 *
 * Read-only on purpose. Signing in to a service needs a browser and must
 * never pass through a chat, so this server only reports what exists; the
 * Elephant console does the connecting.
 */
export class StorageConnections {
  constructor(private readonly api: CalypsoApiClient) {}

  async overview(): Promise<StorageOverview> {
    const body = await this.api.request<unknown>("/storage/connections", {
      method: "GET",
    });
    const record = asRecord(body) ?? {};
    return {
      enabled: record.enabled === true,
      services: Array.isArray(record.services) ? record.services : [],
      connections: Array.isArray(record.connections) ? record.connections : [],
    };
  }
}
