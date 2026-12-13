import type { IncomingHttpHeaders } from "node:http";
import { classifyInboundRequest } from "@modelcontextprotocol/server";

const LONGEST_LOGGED = 64;

/**
 * What one request said about the MCP protocol it speaks. Everything here is
 * safe for a log line: a version, a method name and a verdict, never the
 * request's params.
 */
export type CallerProtocol = {
  /** The `MCP-Protocol-Version` header, as sent. */
  readonly protocol?: string;
  /** The JSON-RPC method asked for, or `batch`. */
  readonly rpc?: string;
  /**
   * How the MCP library reads the request: `legacy` (the handshake protocol
   * every client spoke until 2026-07-28), `modern` (a complete request on
   * the 2026-07-28 protocol) or `reject` (one it would refuse).
   */
  readonly era?: "legacy" | "modern" | "reject";
  /** For `reject`: the check that failed and the JSON-RPC error code. */
  readonly refusal?: string;
};

function one(header: string | string[] | undefined): string | undefined {
  return Array.isArray(header) ? header[0] : header;
}

function logged(value: unknown): string | undefined {
  return typeof value === "string" && value
    ? value.slice(0, LONGEST_LOGGED)
    : undefined;
}

/**
 * Reads a request's protocol facts for the request log.
 *
 * The verdict is the library's own, so the log says what its new-protocol
 * path would do with a request whether or not this server has that path
 * switched on. That is how we learn what a client sends before depending on
 * it.
 */
export const CallerProtocol = {
  of(headers: IncomingHttpHeaders, body: unknown): CallerProtocol {
    const version = one(headers["mcp-protocol-version"]);
    const outcome = classifyInboundRequest({
      httpMethod: "POST",
      protocolVersionHeader: version,
      mcpMethodHeader: one(headers["mcp-method"]),
      mcpNameHeader: one(headers["mcp-name"]),
      body,
    });
    const method =
      body && typeof body === "object" && !Array.isArray(body)
        ? (body as Record<string, unknown>).method
        : undefined;
    return {
      protocol: logged(version),
      rpc: Array.isArray(body) ? "batch" : logged(method),
      era: outcome.kind,
      ...(outcome.kind === "reject"
        ? { refusal: `${outcome.rung} ${outcome.code}` }
        : {}),
    };
  },
};
