import { ManifestBuilder } from "../ManifestBuilder.js";
import { OpenAITarget } from "../OpenAITarget.js";
import type { PackageView } from "../PackageView.js";
import type { Profile } from "../Profile.js";
import type { Finding, McpAuthConfig } from "../types.js";
import { FindingList } from "./FindingList.js";
import type { Rule } from "./Rule.js";

type ServerEntry = { extensions?: Record<string, { auth?: McpAuthConfig }> };

/**
 * A profile that declares `mcp.auth` ships it, whole, on its server's entry
 * in `.mcp.json`, and what it declares can sign someone in: an OAuth server
 * names its endpoints and how the client identifies itself, asks only for
 * scopes the profile has, and names the MCP endpoint as its resource.
 */
export class McpAuthRule implements Rule {
  readonly id = "McpAuthRule";
  private static readonly TYPES = ["none", "oauth", "mixed"];
  private static readonly MODES = ["provided", "dcr", "cimd"];

  async check(view: PackageView, profile: Profile): Promise<Finding[]> {
    const out = new FindingList(this.id);
    const path = OpenAITarget.MCP_PATH;
    const { serverName, url, scope, auth } = profile.config.mcp;
    const servers = view.json<{ mcpServers?: Record<string, ServerEntry> }>(path)?.mcpServers ?? {};
    const shipped = servers[serverName]?.extensions?.[ManifestBuilder.EXTENSION]?.auth;
    if (!auth) {
      if (shipped) out.error("declares auth the profile does not have (mcp.auth)", path);
      return out.findings;
    }
    if (JSON.stringify(shipped) !== JSON.stringify(auth)) {
      out.error(`extensions.${ManifestBuilder.EXTENSION}.auth must equal the profile's mcp.auth`, path);
    }
    if (!McpAuthRule.TYPES.includes(auth.type)) {
      out.error(`mcp.auth.type "${String(auth.type)}" is not one of ${McpAuthRule.TYPES.join(", ")}`, "plugin.config.json");
    }
    if (auth.type === "none") return out.findings;
    for (const field of ["authorizationUrl", "tokenUrl"] as const) {
      if (!auth[field]) out.error(`mcp.auth.${field} is required for ${auth.type}`, "plugin.config.json");
    }
    const mode = auth.client?.mode;
    if (!mode || !McpAuthRule.MODES.includes(mode)) {
      out.error(`mcp.auth.client.mode must be one of ${McpAuthRule.MODES.join(", ")}`, "plugin.config.json");
    }
    if (mode === "dcr" && !auth.registrationUrl) out.error("mcp.auth.registrationUrl is required for dcr", "plugin.config.json");
    if (mode === "provided" && !auth.client?.clientId) out.error("mcp.auth.client.clientId is required for provided", "plugin.config.json");
    if (auth.resource !== undefined && auth.resource !== url) {
      out.error(`mcp.auth.resource must be the MCP url (${url})`, "plugin.config.json");
    }
    const granted = scope.split(/\s+/).filter(Boolean);
    for (const asked of auth.defaultScopes ?? []) {
      if (!granted.includes(asked)) out.error(`mcp.auth.defaultScopes asks for "${asked}", which is not in mcp.scope`, "plugin.config.json");
    }
    return out.findings;
  }
}
