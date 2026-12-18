import type { IncomingMessage, ServerResponse } from "node:http";
import {
  type NodeMcpRequestHandler,
  toNodeHandler,
} from "@modelcontextprotocol/node";
import {
  type AuthInfo,
  createMcpHandler,
  legacyStatelessFallback,
  type McpRequestContext,
  type McpServer,
} from "@modelcontextprotocol/server";
import { AuthChallenge } from "../auth/AuthChallenge.js";
import type { BearerAuthenticator } from "../auth/BearerAuthenticator.js";
import type { Credential } from "../auth/Credential.js";
import type { ProtectedResource } from "../auth/ProtectedResource.js";
import { ToolRound } from "../tools/ToolRound.js";
import { CallerProtocol } from "./CallerProtocol.js";
import type { RateLimiter } from "./RateLimiter.js";

export type StatelessMcpEndpointOptions<
  Resource extends ProtectedResource = ProtectedResource,
> = {
  readonly preset: Resource;
  readonly authenticator: BearerAuthenticator;
  /** Shared by every endpoint of a server, so a caller's budget spans them. */
  readonly limiter: RateLimiter;
  /**
   * Whether the endpoint also answers the 2026-07-28 protocol, which has no
   * handshake. Off unless said: a request on it is then refused with a 400
   * that tells the client which versions are served, and the client falls
   * back to the handshake, exactly as before the server could speak it.
   */
  readonly newProtocol?: boolean;
};

/**
 * What the caller's app said, on the request being served, that it can do.
 * A product reads it to list a tool as it will behave for this caller.
 */
export type CallerAbilities = {
  /**
   * Whether the app can put a tool's question to the person (see
   * `ToolRound`). False for every caller on the handshake protocol.
   */
  readonly asks: boolean;
};

/** What one request to an endpoint came to: a served principal, or a refusal. */
export type EndpointOutcome = {
  readonly principal?: string;
  /** Why authentication refused the request; see AuthChallenge.logReason. */
  readonly refused?: string;
  /** The protocol the request spoke, for the request log. */
  readonly spoke?: CallerProtocol;
};

/**
 * One protected resource served over stateless Streamable HTTP.
 *
 * Every POST is authenticated, checked against the caller's request budget,
 * then handled by a fresh MCP server built for that caller alone. Nothing
 * survives the request, so any instance can serve any call. What the server
 * holds is the subclass's to say: `serverFor` is the one step that differs
 * between products.
 *
 * Both protocols are served by the same `serverFor`, so a tool cannot be
 * listed one way on the handshake protocol and another way on the new one.
 */
export abstract class StatelessMcpEndpoint<
  Resource extends ProtectedResource = ProtectedResource,
> {
  readonly preset: Resource;
  private readonly authenticator: BearerAuthenticator;
  private readonly limiter: RateLimiter;
  private readonly serve: NodeMcpRequestHandler;

  constructor(options: StatelessMcpEndpointOptions<Resource>) {
    this.preset = options.preset;
    this.authenticator = options.authenticator;
    this.limiter = options.limiter;
    const build = (request: McpRequestContext) =>
      this.serverFor(
        StatelessMcpEndpoint.callerOf(request.authInfo),
        StatelessMcpEndpoint.abilitiesOf(request.authInfo),
      );
    this.serve = toNodeHandler(
      options.newProtocol
        ? createMcpHandler(build, { onerror: StatelessMcpEndpoint.report })
        : {
            fetch: legacyStatelessFallback(build, StatelessMcpEndpoint.report),
          },
      { onerror: StatelessMcpEndpoint.report },
    );
  }

  /**
   * The MCP server for one authenticated caller, built for this request.
   * `caller` is what their app can do, for a product whose tools differ by it.
   */
  protected abstract serverFor(
    credential: Credential,
    caller: CallerAbilities,
  ): Promise<McpServer>;

  /** Who was served, or why the request was refused. */
  async handle(
    req: IncomingMessage,
    res: ServerResponse,
    body: unknown,
  ): Promise<EndpointOutcome> {
    const spoke = CallerProtocol.of(req.headers, body);
    const result = await this.authenticator.authenticate(
      req.headers.authorization,
      this.preset,
    );
    if (result instanceof AuthChallenge) {
      StatelessMcpEndpoint.refuse(res, result);
      return { refused: result.logReason(), spoke };
    }
    const decision = this.limiter.take(result.principal);
    if (!decision.allowed) {
      StatelessMcpEndpoint.throttle(res, decision.retryAfterSeconds);
      return { principal: result.principal, spoke };
    }
    const caller: CallerAbilities = {
      asks: spoke.era === "modern" && StatelessMcpEndpoint.asks(body),
    };
    await this.serve(
      Object.assign(req, { auth: StatelessMcpEndpoint.pass(result, caller) }),
      res,
      body,
    );
    return { principal: result.principal, spoke };
  }

  /**
   * The caller, in the form the MCP library carries from a request to the
   * server built for it. The library reads nothing from it: it is handed
   * back to `callerOf` untouched.
   */
  private static pass(
    credential: Credential,
    caller: CallerAbilities,
  ): AuthInfo {
    return {
      token: "",
      clientId: credential.principal,
      scopes: [...credential.scopes],
      extra: { credential, caller },
    };
  }

  private static abilitiesOf(passed: AuthInfo | undefined): CallerAbilities {
    return (passed?.extra?.caller as CallerAbilities) ?? { asks: false };
  }

  /** Whether one request's envelope says its app shows questions. */
  private static asks(body: unknown): boolean {
    if (!body || typeof body !== "object" || Array.isArray(body)) return false;
    const params = (body as { params?: unknown }).params;
    return params && typeof params === "object"
      ? ToolRound.showsQuestions((params as { _meta?: unknown })._meta)
      : false;
  }

  private static callerOf(passed: AuthInfo | undefined): Credential {
    const credential = passed?.extra?.credential;
    if (!credential) throw new Error("A request reached MCP with no caller.");
    return credential as Credential;
  }

  private static report(error: Error): void {
    // A request the library refused is the caller's doing, and the request
    // log already says so (`era`, `refusal`); only our own failures go here.
    if (error.message.startsWith("Rejected inbound request")) return;
    console.error("Unhandled request error:", error);
  }

  private static refuse(res: ServerResponse, challenge: AuthChallenge): void {
    res.writeHead(challenge.status, {
      "Content-Type": "application/json",
      "WWW-Authenticate": challenge.header(),
    });
    res.end(JSON.stringify(challenge.body()));
  }

  private static throttle(res: ServerResponse, retryAfterSeconds: number) {
    res.writeHead(429, {
      "Content-Type": "application/json",
      "Retry-After": String(retryAfterSeconds),
    });
    res.end(
      JSON.stringify({
        jsonrpc: "2.0",
        error: {
          code: -32000,
          message: `Too many requests. Try again in ${retryAfterSeconds} s.`,
        },
        id: null,
      }),
    );
  }
}
