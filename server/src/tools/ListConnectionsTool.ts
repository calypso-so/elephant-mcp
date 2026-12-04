import { connectionsUrl } from "../ElephantConsole.js";
import { ToolGroup } from "../presets/ToolGroup.js";
import { StorageConnectionView } from "../views/StorageConnectionView.js";
import { StorageServiceView } from "../views/StorageServiceView.js";
import {
  ElephantTool,
  type ToolArgs,
  type ToolOutput,
} from "./ElephantTool.js";
import type { ToolContext } from "./ToolContext.js";

const inputSchema = {};

/** `elephant-list-connections`: what can be connected, and what already is. */
export class ListConnectionsTool extends ElephantTool<typeof inputSchema> {
  readonly name = "elephant-list-connections";
  readonly title = "List connections";
  readonly description = [
    "Lists the storage services Elephant can import files from (each with its id, name and status), the ones this team has already connected, and the link to the page where a person connects one.",
    "",
    "Use it when the user asks what they can connect, whether a service such as Dropbox is connected, or where their files could come from.",
    "A service marked `coming_soon` cannot be connected yet: say so instead of offering it. To give the user the link for one service, use elephant-connect-source.",
  ].join("\n");
  readonly inputSchema = inputSchema;
  readonly group = ToolGroup.connect;
  readonly annotations = {
    readOnlyHint: true,
    destructiveHint: false,
    idempotentHint: true,
    openWorldHint: false,
  };
  protected readonly failure = "Listing the team's connections failed.";

  protected async run(
    _args: ToolArgs<typeof inputSchema>,
    { api, log }: ToolContext,
  ): Promise<ToolOutput> {
    const overview = await api.storage.overview();
    const services = overview.services.map((service) =>
      StorageServiceView.of(service, overview.enabled),
    );
    const connections = overview.enabled
      ? overview.connections.map((connection) =>
          StorageConnectionView.of(connection),
        )
      : [];
    await log.event("info", "Listed storage connections.", {
      tool: this.name,
      serviceCount: services.length,
      connectionCount: connections.length,
    });
    return {
      json: { services, connections, connect_url: connectionsUrl() },
    };
  }
}
