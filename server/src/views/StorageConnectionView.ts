import { asRecord, present, trimmedString } from "./viewFields.js";

/** One connection to a storage service, as its team may read it. */
export type PublicStorageConnection = {
  id: string;
  service?: string;
  service_name?: string;
  status?: string;
  connected_at?: string;
};

/**
 * Which service is connected, and since when. The account behind it (an
 * email, a name) is deliberately not a field: a chat does not need it, and
 * the console shows it to the person who signed in.
 */
export class StorageConnectionView {
  private constructor(private readonly connection: Record<string, unknown>) {}

  static of(value: unknown): PublicStorageConnection {
    return new StorageConnectionView(asRecord(value) ?? {}).fields();
  }

  private fields(): PublicStorageConnection {
    const connection = this.connection;
    return present({
      id: trimmedString(connection.id) ?? "",
      service: trimmedString(connection.service),
      service_name: trimmedString(connection.service_name),
      status: trimmedString(connection.status),
      connected_at: trimmedString(connection.connected_at),
    }) as PublicStorageConnection;
  }
}
