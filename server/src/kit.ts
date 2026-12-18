/**
 * The parts of this server that are not about Elephant.
 *
 * Bearer authentication against Calypso's authorization server, a stateless
 * Streamable HTTP endpoint, the tool, card, group and preset base classes, and
 * the small helpers they lean on. Another Calypso MCP server imports these from
 * `@calypsohq/elephant-mcp-server/kit` and adds only its own tools.
 *
 * Nothing here knows about knowledge, buckets or agents; those stay in the
 * Elephant server proper.
 */

// The MCP server class a product builds on, from the one copy of the MCP
// library the kit is built on. A product that brought its own copy would hand
// the kit a server the kit does not recognise.
export { McpServer } from "@modelcontextprotocol/server";
export { ApiKeyStrategy } from "./auth/ApiKeyStrategy.js";
export { AuthChallenge } from "./auth/AuthChallenge.js";
export type { AuthStrategy } from "./auth/AuthStrategy.js";
export { BearerAuthenticator } from "./auth/BearerAuthenticator.js";
export type { Credential, GrantFacts } from "./auth/Credential.js";
export { GrantScopes } from "./auth/GrantScopes.js";
export {
  JwtGrantStrategy,
  type JwtGrantStrategyOptions,
} from "./auth/JwtGrantStrategy.js";
export type { ProtectedResource } from "./auth/ProtectedResource.js";
export { TokenCipher } from "./auth/TokenCipher.js";
export {
  CalypsoApiClient,
  CalypsoApiError,
  type CalypsoRequest,
} from "./calypso/CalypsoApiClient.js";
export type { CalypsoApiConfig } from "./calypso/CalypsoApiConfig.js";
export {
  asRecord,
  numberOrUndefined,
  trimmedString,
} from "./calypso/coerce.js";
export { CardRegistrar } from "./cards/CardRegistrar.js";
export { HostAbilities } from "./cards/HostAbilities.js";
export {
  CARD_MIME_TYPE,
  type CardLoads,
  type CardMeta,
  McpCard,
} from "./cards/McpCard.js";
export type { CallerProtocol } from "./http/CallerProtocol.js";
export { HttpConfig } from "./http/HttpConfig.js";
export { HttpServer, type HttpServerOptions } from "./http/HttpServer.js";
export { ProtectedResourceMetadata } from "./http/ProtectedResourceMetadata.js";
export { RateLimiter } from "./http/RateLimiter.js";
export {
  type CallerAbilities,
  type EndpointOutcome,
  StatelessMcpEndpoint,
  type StatelessMcpEndpointOptions,
} from "./http/StatelessMcpEndpoint.js";
export { PostBudget } from "./notices/PostBudget.js";
export {
  SlackUsageNotices,
  type SlackUsageNoticesOptions,
} from "./notices/SlackUsageNotices.js";
export type {
  ProductWording,
  ServerIdentity,
  ToolSummarizer,
  UsageField,
  UsageSummary,
} from "./notices/UsageMessage.js";
export {
  NoUsageNotices,
  type ToolCall,
  type UsageNotices,
} from "./notices/UsageNotices.js";
export { ToolGroup } from "./presets/ToolGroup.js";
export {
  type InstructionComposer,
  type PresetTool,
  ToolPreset,
  type ToolPresetOptions,
} from "./presets/ToolPreset.js";
export {
  type InputShape,
  McpTool,
  type ToolArgs,
  type ToolAsk,
  type ToolAudience,
  type ToolImage,
  type ToolOutput,
  type ToolRuntime,
} from "./tools/McpTool.js";
export { ToolLogger } from "./tools/ToolLogger.js";
export { type ToolCallReport, ToolRegistrar } from "./tools/ToolRegistrar.js";
export {
  type QuestionFields,
  type ToolAnswer,
  type ToolQuestion,
  ToolRound,
} from "./tools/ToolRound.js";
export { ErrorView } from "./views/ErrorView.js";
export { plainText, present } from "./views/viewFields.js";
