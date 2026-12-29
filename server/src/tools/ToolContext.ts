import type { AgentCatalog } from "../calypso/AgentCatalog.js";
import type { CalypsoApi } from "../calypso/CalypsoApi.js";
import type { KnowledgeInventory } from "../calypso/KnowledgeInventory.js";
import type { ToolFindings } from "../notices/ToolFindings.js";
import type { UsageNotices } from "../notices/UsageNotices.js";
import type { ToolLogger } from "./ToolLogger.js";

/**
 * Everything a tool needs for one request: the Calypso API as the caller,
 * the caller's agents, what the user has in Elephant, a logger, and the
 * operator notices told after each call.
 *
 * Built per request from the caller's credential, so a tool can never reach
 * another caller's key or data.
 */
export type ToolContext = {
  /** Whether this connection may save: decides where the hatch sends a first source. */
  readonly canAdd?: boolean;
  readonly api: CalypsoApi;
  readonly agents: AgentCatalog;
  readonly inventory: KnowledgeInventory;
  readonly log: ToolLogger;
  readonly notices: UsageNotices;
  /**
   * True when this caller is offered the plan card (`elephant-usage`): a
   * plan limit's text then points the assistant at it.
   */
  readonly planCards?: boolean;
  /** Where a plan tool leaves what it found, for the operator channel. */
  readonly found?: ToolFindings;
};
