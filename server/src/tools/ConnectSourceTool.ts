import { z } from "zod";
import { connectionsUrl } from "../ElephantConsole.js";
import { ToolGroup } from "../presets/ToolGroup.js";
import {
  type PublicStorageService,
  StorageServiceView,
} from "../views/StorageServiceView.js";
import {
  ElephantTool,
  type ToolArgs,
  type ToolOutput,
} from "./ElephantTool.js";
import type { ToolContext } from "./ToolContext.js";

const inputSchema = {
  service: z
    .string()
    .min(1)
    .describe(
      'The storage service to connect: its id or name as listed by elephant-list-connections, for example "dropbox".',
    ),
};

/**
 * `elephant-connect-source`: the link to connect one storage service.
 *
 * It hands over a link and nothing else. Signing in needs a browser, and a
 * password, key or code typed into a chat would be read by the model and
 * kept in the conversation, so this tool has no input that could carry one.
 */
export class ConnectSourceTool extends ElephantTool<typeof inputSchema> {
  readonly name = "elephant-connect-source";
  readonly title = "Connect a storage source";
  readonly description = [
    "Returns the link the user opens in the Elephant console to connect a storage service, such as Dropbox, so its files can be imported into their buckets.",
    "",
    "Use it when the user asks to connect, link or import from a storage service. Give them the link and tell them they finish there: they sign in to the service and pick the files.",
    "It changes nothing: nothing is connected until the user finishes in the console. It never asks for and never accepts a password, a key or a code; if the user offers one, tell them not to share it and give them the link instead.",
    "A service that is `coming_soon` gets no link: say it is not available yet.",
  ].join("\n");
  readonly inputSchema = inputSchema;
  readonly group = ToolGroup.connect;
  readonly annotations = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  };
  protected readonly failure = "Getting the connection link failed.";

  protected async run(
    args: ToolArgs<typeof inputSchema>,
    { api, log }: ToolContext,
  ): Promise<ToolOutput> {
    const overview = await api.storage.overview();
    const services = overview.services.map((service) =>
      StorageServiceView.of(service, overview.enabled),
    );
    const service = ConnectSourceTool.find(services, args.service);
    if (!service) throw new Error(ConnectSourceTool.unknown(services));
    const name = service.name ?? service.id;
    await log.event("info", "Answered a request to connect a storage source.", {
      tool: this.name,
      service: service.id,
      status: service.connected ? "connected" : service.status,
    });
    if (service.status === "coming_soon") {
      return {
        json: {
          service,
          status: "coming_soon",
          next: `${name} cannot be connected yet. It is coming soon.`,
        },
      };
    }
    if (service.connected) {
      return {
        json: {
          service,
          status: "connected",
          connect_url: connectionsUrl(),
          next: `${name} is already connected. Open the link to import more files or to disconnect it.`,
        },
      };
    }
    return {
      json: {
        service,
        status: "available",
        connect_url: connectionsUrl(service.id),
        next: `Open the link, sign in to ${name} and pick the files to import. Nothing is connected until you finish there.`,
      },
    };
  }

  /** By id or by name, however the user wrote it: "Google Drive", "google-drive". */
  private static find(
    services: PublicStorageService[],
    asked: string,
  ): PublicStorageService | undefined {
    const wanted = ConnectSourceTool.key(asked);
    if (!wanted) return undefined;
    return services.find(
      (service) =>
        ConnectSourceTool.key(service.id) === wanted ||
        ConnectSourceTool.key(service.name ?? "") === wanted,
    );
  }

  private static key(value: string): string {
    return value.toLowerCase().replace(/[^a-z0-9]/g, "");
  }

  private static unknown(services: PublicStorageService[]): string {
    const available = services
      .filter((service) => service.status === "available")
      .map((service) => service.name ?? service.id);
    return available.length > 0
      ? `That is not a storage service Elephant can connect. Available now: ${available.join(", ")}.`
      : "That is not a storage service Elephant can connect, and none is available to connect yet.";
  }
}
