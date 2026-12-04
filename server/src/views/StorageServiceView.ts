import { asRecord, present, trimmedString } from "./viewFields.js";

/** A storage service, as a person choosing what to connect may read it. */
export type PublicStorageService = {
  id: string;
  name?: string;
  /** `coming_soon` cannot be connected yet. */
  status: "available" | "coming_soon";
  /** The team already has a connection to it. */
  connected: boolean;
};

/**
 * A storage service's id, name and whether it can be connected. Anything
 * else the API may one day send about a service (its endpoint, its app
 * settings) is not a user's to read, so the view names its four fields.
 */
export class StorageServiceView {
  private constructor(private readonly service: Record<string, unknown>) {}

  /**
   * `enabled` is the deployment's switch: while connections are off, no
   * service can be connected, whatever its own status says.
   */
  static of(value: unknown, enabled = true): PublicStorageService {
    return new StorageServiceView(asRecord(value) ?? {}).fields(enabled);
  }

  private fields(enabled: boolean): PublicStorageService {
    const service = this.service;
    const available = enabled && service.status === "available";
    return present({
      id: trimmedString(service.id) ?? "",
      name: trimmedString(service.name),
      status: available ? "available" : "coming_soon",
      connected: enabled && service.connected === true,
    }) as PublicStorageService;
  }
}
