# Elephant MCP server: PDF AI & docs Q&A for Claude, ChatGPT and Cursor

Chat with your PDFs, documents and web pages from any MCP client, and get every answer with the file and page it came from. Save a file once at [elephant.calypso.so](https://elephant.calypso.so), then ask it from Claude, Claude Code, ChatGPT, Cursor or Windsurf.

- **Ask** your lecture notes, research papers, contracts, manuals, invoices and reports a question, and get an answer that cites its source.
- **Search** for the exact passage, returned in full with its file and page.
- **Save** PDFs, file links and web pages into buckets (folders) without leaving the chat.
- **No guessing**: when your sources do not cover a question, Elephant says so.

It is retrieval-augmented generation (RAG) over your own documents with nothing to run: no vector database, no embeddings to manage. See the [full readme](https://github.com/calypso-so/elephant-mcp#readme) for use cases and the hosted, no-key install.

One codebase, two shapes:

- **Hosted**: stateless, one process serves both plugins over Streamable HTTP with OAuth (`dist/index.js`, deployed at `mcp.calypso.so`).
- **Local**: `elephant-mcp` on stdio for one API key, published to npm as `@calypsohq/elephant-mcp-server` (`dist/stdio.js`).

## Local (stdio)

```bash
CALYPSO_API_KEY=sk-… npx -y @calypsohq/elephant-mcp-server [--preset all|elephant|elephant-builder]
```

| Env | Default | Purpose |
|---|---|---|
| `CALYPSO_API_KEY` | — | the caller's Calypso API key (required; env only, never a flag) |
| `CALYPSO_API_BASE_URL` | `https://api.calypso.so/v1` | Calypso API |
| `ELEPHANT_PRESET` | `all` | default for `--preset` |

`all` publishes every tool under the `elephant` server name; `elephant` keeps the four reading tools only, as it always has locally. Both hatch, and neither is served over HTTP. Discovery and the knowledge inventory load once at startup. Nothing of ours writes to stdout, which belongs to the protocol; `--help` and `--version` answer on stderr.

## Endpoints

| Path | Purpose |
|---|---|
| `POST /elephant/mcp` | Elephant: every tool, offered by the scopes the caller's grant carries |
| `POST /elephant/builder/mcp` | Elephant Builder (the four add tools; kept for existing connections) |
| `GET /.well-known/oauth-protected-resource/elephant/mcp` | RFC 9728 metadata for Elephant |
| `GET /.well-known/oauth-protected-resource/elephant/builder/mcp` | RFC 9728 metadata for Elephant Builder |
| `GET /healthz` | `{ ok, version }` |

`GET` and `DELETE` on an MCP path answer 405: there are no server-side sessions and no SSE resumption. Every `POST` builds a fresh server bound to the caller's credential, so any instance can serve any request.

## Authentication

- **OAuth access token** from `login.calypso.so`: ES256 JWT, `aud` = the endpoint URL, `scope` = the scopes the user allowed (`elephant:read`, and on `/elephant/mcp` optionally `elephant:write` and `elephant:organise`), and an `ek` claim holding the grant's Calypso API key sealed with AES-256-GCM (`base64url(iv) "." base64url(ciphertext‖tag)`). A token for one endpoint is refused on the other.
- **Calypso API key** (`Authorization: Bearer sk-…`), for testing and clients that cannot do OAuth. Header only, never in the URL.

An unauthenticated request gets `401` with `WWW-Authenticate: Bearer resource_metadata="…"`, which is how ChatGPT discovers sign-in.

## Configuration

What the HTTP server reads when you run it yourself (`npm start`). Sign-in with Calypso happens on the hosted endpoint only; a local HTTP server takes a Calypso API key as a bearer token.

| Env | Default | Purpose |
|---|---|---|
| `PORT` | `8080` | listen port |
| `CALYPSO_API_BASE_URL` | `https://api.calypso.so/v1` | Calypso API |
| `ELEPHANT_REQUESTS_PER_MINUTE` | `120` | per-caller request budget |

## Layout

```
src/
  index.ts               hosted entry point: reads HttpConfig, composes and starts the HTTP server
  stdio.ts               local entry point (`elephant-mcp`): one server over stdio for the key in the env
  stdio/                 StdioOptions (flags + env) and LocalPresets (`all`, the local-only preset)
  ElephantMcpServer.ts   builds one MCP server for one preset and one caller
  tools/                 one class per tool, each owning its name, wording and inputs
    ElephantTool.ts        base class: call() turns failures into readable tool errors
    AskTool, SearchTool, ListBucketsTool, OpenSourceTool            (Elephant)
    AddFileTool, AddFilesTool, AddWebsiteTool, CreateBucketTool     (add)
    RenameBucketTool, MoveSourcesTool                               (organise)
    ToolContext.ts, ToolLogger.ts, schemaParts.ts
  views/                 what a tool answers: one view per kind of record (SourceView, BucketView,
                         BatchView, WebsiteView, SearchView, MoveView), each naming the fields it
                         returns. No API record is handed to a client as it is. ErrorView
                         clears a failure of ids and index paths
  presets/               ToolPreset + ToolPresetRegistry: each endpoint's path, scope and tools;
                         ToolGroup (read, add, organise) and PresetInstructions, which decide
                         what one caller is offered and told
  calypso/               the Calypso API as one caller sees it (CalypsoApi groups the resources:
                         AgentResponses, KnowledgeSearch, KnowledgeBuckets, KnowledgeFiles,
                         KnowledgeBatches, KnowledgeWebsites) plus agent discovery
  auth/                  BearerAuthenticator + ApiKeyStrategy, JwtGrantStrategy, TokenCipher, AuthChallenge
  http/                  HttpServer, McpEndpoint, ProtectedResourceMetadata, ModelCatalogCache,
                         RateLimiter, HttpConfig, HostedServer (composition root)
```

Each request builds a fresh `ElephantMcpServer` bound to the caller's key, so tools hold no state between calls. `elephant-ask` is stateless too: every question is its own conversation, and a follow-up must carry its subject in the prompt.

Uploads take a ChatGPT attachment (`file`, declared in `_meta["openai/fileParams"]`), a public `sourceUrl`, or `contentBase64`. An attachment's temporary download link is handed to Calypso to import, so the bytes never pass through this server. Nothing reads from the server's disk.

Tools answer with views, not API records. The Calypso API's records also carry what only Calypso needs: which key added a file, index store and operation names, task and request ids, the workspace id. A view names each field it returns, so none of that reaches a client, including fields the API adds later. Error messages keep their code and advice and lose the same things; the server's own log keeps them whole.

Each caller (grant or API key) gets `ELEPHANT_REQUESTS_PER_MINUTE` requests per minute across both endpoints (default 120); over that, `429` with `Retry-After`.

## Kit

The parts of this server that are not about Elephant are exported as
`@calypsohq/elephant-mcp-server/kit` ([`src/kit.ts`](src/kit.ts)): bearer authentication against
Calypso's authorization server, the stateless endpoint (`StatelessMcpEndpoint`), the tool, group
and preset base classes (`McpTool`, `ToolGroup`, `ToolPreset`), `ToolRegistrar`, the rate limiter,
`HttpConfig` and the Calypso API client. Another Calypso MCP server builds on these and adds only
its own tools.

A tool can also bring a card, a small page a host that supports MCP Apps draws beside the tool's
result. The card is an `McpCard`; the tool names it (`card`), may be for its card alone
(`audience: "card"`), and hands the card what the model should not read through its output's
`forCard`.

A tool can also put a question to the person through their own app, and go on only with their
answer: its output is `{ ask }` (a message and a small form), the app shows it outside the
conversation, and the app calls the tool again with what the person did. That second call's
`round` (`ToolRound`) carries the answer. Only an app that says, on the request itself, that it
shows such questions is asked (`round.canAsk`), which is said on the 2026-07-28 protocol alone;
any other caller gets whatever the tool answers without asking. `serverFor` is told the same
(`caller.asks`), so a product can list a tool as it will behave for that caller. The endpoint keeps nothing
between the two calls, so what a tool must recognise goes out as the question's `state` and comes
back through the caller: a tool that acts on it signs it first.

Elephant itself has no cards and asks no questions, and a tool that uses none of this is listed
exactly as before:

```ts
import { McpTool, StatelessMcpEndpoint, ToolGroup, ToolPreset } from "@calypsohq/elephant-mcp-server/kit";
```

`tests/kit.test.mjs` stands a toy server up from the kit alone and pins the list of exports.

Since 2.0.0 the kit is built on the MCP TypeScript library 2.x (`@modelcontextprotocol/server`)
and zod 4. A product takes `McpServer` from the kit, not from the library, so the two share one
copy of it, and writes its tools' inputs with zod 4. How those inputs are listed to a client is
the kit's to say (`ListedSchema`): JSON Schema draft-07, as it has always been.

An endpoint serves the handshake protocol every client speaks (up to 2025-11-25) exactly as
before. Built with `newProtocol: true` it also answers the 2026-07-28 protocol, which has no
handshake, from the same `serverFor`. `tests/protocols.test.mjs` talks to one endpoint both ways.

## MCP Registry

The server is listed in the official [MCP Registry](https://registry.modelcontextprotocol.io) as `io.github.calypso-so/elephant-mcp-server`. [`server.json`](./server.json) is what the registry holds: the hosted endpoint and this npm package.

## Commands

```bash
npm ci
npm test          # build + node --test
npm run lint
npm run smoke     # spawns the HTTP server locally and probes discovery, challenges, 405s
npm run smoke:stdio                        # spawns elephant-mcp per preset and checks tools/list
SMOKE_API_KEY=sk-… npm run smoke:stdio     # same, plus a real elephant-list-buckets call
npm start         # node dist/index.js
```
