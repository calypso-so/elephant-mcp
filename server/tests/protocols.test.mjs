import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import * as kit from "@calypsohq/elephant-mcp-server/kit";
import {
  Client as NewClient,
  StreamableHTTPClientTransport as NewHttpTransport,
} from "@modelcontextprotocol/client";
import { Client as OldClient } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport as OldHttpTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { z } from "zod";

// One endpoint, two protocols. Every client in use speaks the handshake
// protocol (up to 2025-11-25); the 2026-07-28 protocol has no handshake and is
// served only when the endpoint is told to. These tests stand a toy endpoint up
// from the kit alone and talk to it both ways: with the client library every
// product was built on (1.x), with the newer one, and with raw requests.

const {
  ApiKeyStrategy,
  BearerAuthenticator,
  HttpConfig,
  HttpServer,
  McpCard,
  McpServer,
  McpTool,
  ProtectedResourceMetadata,
  RateLimiter,
  StatelessMcpEndpoint,
  ToolGroup,
  ToolLogger,
  ToolPreset,
  ToolRegistrar,
} = kit;

const KEY = "sk-0123456789abcdef0123";
const NEW = "2026-07-28";
const OLD_VERSIONS =
  "2025-11-25, 2025-06-18, 2025-03-26, 2024-11-05, 2024-10-07";

const look = ToolGroup.define({
  id: "look",
  scope: "toy:read",
  can: "look things up",
  cannot: "",
});

class ToyCard extends McpCard {
  uri = "ui://toy/board-v1.html";
  name = "Toy board";
  description = "Shows the toy board.";
  domain = "https://toy.example.test";
  html() {
    return "<!doctype html><title>Toy board</title>";
  }
}

class EchoTool extends McpTool {
  name = "toy-echo";
  title = "Echo";
  description = "Says back what it was told.";
  inputSchema = {
    text: z.string().trim().min(1).describe("What to say back."),
    times: z.number().int().min(1).max(3).optional().describe("How often."),
  };
  group = look;
  annotations = {
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: false,
  };
  card = new ToyCard();
  failure = "Could not echo.";

  async run(args, context) {
    return {
      json: { said: args.text, length: args.text.length, by: context.who },
      forCard: { board: "for the card only" },
    };
  }
}

const preset = new ToolPreset({
  id: "toy",
  path: "/mcp",
  serverName: "toy",
  displayName: "Toy by Calypso",
  instructions: "A toy server.",
  scope: look.scope,
  tools: [new EchoTool()],
});

/** The endpoint a product writes: a server for the caller who was let in. */
class ToyEndpoint extends StatelessMcpEndpoint {
  async serverFor(credential) {
    const server = new McpServer(
      { name: preset.serverName, version: "0" },
      { capabilities: { logging: {} }, instructions: "A toy server." },
    );
    const context = {
      log: new ToolLogger(server, credential.principal),
      who: credential.principal,
    };
    for (const tool of preset.toolsFor(kit.GrantScopes.everything())) {
      ToolRegistrar.register(server, tool, context);
    }
    return server;
  }
}

async function serving(newProtocol, run) {
  const metadata = new ProtectedResourceMetadata(
    "https://toy.example.test",
    "https://login.example.test",
  );
  const log = [];
  const http = new HttpServer({
    endpoints: [
      new ToyEndpoint({
        preset,
        authenticator: new BearerAuthenticator([new ApiKeyStrategy()], (p) =>
          metadata.urlFor(p),
        ),
        limiter: new RateLimiter(1000),
        ...(newProtocol === undefined ? {} : { newProtocol }),
      }),
    ],
    metadata,
    maxBodyBytes: 16 * 1024 * 1024,
    version: "0.0.0-test",
    log: (line) => log.push(line),
  });
  const node = createServer((req, res) => void http.route(req, res));
  await new Promise((resolve) => node.listen(0, "127.0.0.1", resolve));
  const url = `http://127.0.0.1:${node.address().port}/mcp`;
  try {
    await run({ url, log });
  } finally {
    await new Promise((resolve) => node.close(resolve));
  }
}

const authorized = { headers: { Authorization: `Bearer ${KEY}` } };

/** A client on the library every product was built on: it shakes hands. */
async function oldClient(url) {
  const client = new OldClient({ name: "old-client", version: "0" });
  await client.connect(
    new OldHttpTransport(new URL(url), { requestInit: authorized }),
  );
  return client;
}

/** A client that tries the new protocol first and falls back, as hosts now do. */
async function newClient(url) {
  const client = new NewClient(
    { name: "new-client", version: "0" },
    { versionNegotiation: { mode: "auto" } },
  );
  await client.connect(
    new NewHttpTransport(new URL(url), { requestInit: authorized }),
  );
  return client;
}

const envelope = (extra = {}) => ({
  "io.modelcontextprotocol/protocolVersion": NEW,
  "io.modelcontextprotocol/clientInfo": { name: "raw", version: "0" },
  "io.modelcontextprotocol/clientCapabilities": {},
  ...extra,
});

/** One raw request on the new protocol: no handshake before it. */
async function raw(url, method, params = {}, meta = envelope()) {
  const response = await fetch(url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${KEY}`,
      "MCP-Protocol-Version": NEW,
      "Mcp-Method": method,
      ...(params.name ? { "Mcp-Name": params.name } : {}),
    },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 7,
      method,
      params: { ...params, _meta: meta },
    }),
  });
  return { status: response.status, body: await response.json() };
}

const posts = (log) => log.filter((line) => line.method === "POST");

test("unless told otherwise, a request on the new protocol gets the 400 a client falls back from", async () => {
  await serving(undefined, async ({ url, log }) => {
    for (const method of ["server/discover", "tools/list"]) {
      const refused = await raw(url, method);
      assert.equal(refused.status, 400);
      assert.deepEqual(refused.body, {
        jsonrpc: "2.0",
        error: {
          code: -32000,
          message: `Bad Request: Unsupported protocol version: ${NEW} (supported versions: ${OLD_VERSIONS})`,
        },
        id: null,
      });
    }

    const requestsBefore = posts(log).length;
    const client = await newClient(url);
    assert.equal(client.getProtocolEra(), "legacy");
    const { tools } = await client.listTools();
    assert.deepEqual(
      tools.map((tool) => tool.name),
      ["toy-echo"],
    );
    const result = await client.callTool({
      name: "toy-echo",
      arguments: { text: "hello" },
    });
    assert.match(result.content[0].text, /"said": "hello"/);
    await client.close();
    // The refused probe, then the handshake: the round trips a call costs today.
    const statuses = posts(log)
      .slice(requestsBefore)
      .map((line) => `${line.rpc} ${line.status}`);
    assert.deepEqual(statuses.slice(0, 3), [
      "server/discover 400",
      "initialize 200",
      "notifications/initialized 202",
    ]);
  });
});

test("told to, the endpoint answers a call on the new protocol in one request", async () => {
  await serving(true, async ({ url, log }) => {
    const discovered = await raw(url, "server/discover");
    assert.equal(discovered.status, 200);
    assert.deepEqual(discovered.body.result.supportedVersions, [NEW]);
    assert.equal(discovered.body.result.instructions, "A toy server.");

    log.length = 0;
    const called = await raw(url, "tools/call", {
      name: "toy-echo",
      arguments: { text: "  hello  ", somethingElse: 1 },
    });
    assert.equal(called.status, 200);
    assert.equal(called.body.id, 7);
    // The same checking as on the handshake protocol: trimmed, extras dropped,
    // and the caller the endpoint let in is the one the tool serves.
    assert.deepEqual(JSON.parse(called.body.result.content[0].text), {
      said: "hello",
      length: 5,
      by: `key:sk-…${KEY.slice(-4)}`,
    });
    assert.equal(called.body.result._meta.board, "for the card only");
    assert.equal(posts(log).length, 1);

    const client = await newClient(url);
    assert.equal(client.getProtocolEra(), "modern");
    const result = await client.callTool({
      name: "toy-echo",
      arguments: { text: "again" },
    });
    assert.match(result.content[0].text, /"said": "again"/);
    await client.close();
  });
});

test("with the new protocol on, a client that shakes hands is served exactly as before", async () => {
  const listings = {};
  for (const newProtocol of [false, true]) {
    await serving(newProtocol, async ({ url }) => {
      const client = await oldClient(url);
      assert.equal(client.getServerVersion().name, "toy");
      assert.equal(client.getInstructions(), "A toy server.");
      listings[newProtocol] = (await client.listTools()).tools;
      const result = await client.callTool({
        name: "toy-echo",
        arguments: { text: "hello" },
      });
      assert.match(result.content[0].text, /"said": "hello"/);
      const card = await client.readResource({ uri: "ui://toy/board-v1.html" });
      assert.equal(card.contents[0].mimeType, "text/html;profile=mcp-app");
      await client.close();
    });
  }
  assert.deepEqual(listings.true, listings.false);
});

test("a tool is listed the same on both protocols", async () => {
  await serving(true, async ({ url }) => {
    const shaking = await oldClient(url);
    const direct = await newClient(url);
    assert.equal(direct.getProtocolEra(), "modern");
    const [old] = (await shaking.listTools()).tools;
    const [modern] = (await direct.listTools()).tools;
    assert.deepEqual(modern, old);
    assert.deepEqual(old._meta, {
      ui: { resourceUri: "ui://toy/board-v1.html" },
    });
    await shaking.close();
    await direct.close();
  });
});

test("an incomplete request on the new protocol is refused, not guessed at", async () => {
  await serving(true, async ({ url, log }) => {
    const refused = await raw(
      url,
      "tools/list",
      {},
      { "io.modelcontextprotocol/protocolVersion": NEW },
    );
    assert.equal(refused.status, 400);
    assert.equal(refused.body.error.code, -32602);
    assert.match(refused.body.error.message, /clientCapabilities: missing/);
    assert.equal(posts(log).at(-1).era, "reject");
  });
});

test("the request log says which protocol and method a caller sent, and how the new path reads it", async () => {
  await serving(false, async ({ url, log }) => {
    await raw(url, "tools/list");
    assert.deepEqual(
      (({ protocol, rpc, era, refusal, status }) => ({
        protocol,
        rpc,
        era,
        refusal,
        status,
      }))(log.at(-1)),
      {
        protocol: NEW,
        rpc: "tools/list",
        // Switched off, so refused; the log still says it would have been served.
        era: "modern",
        refusal: undefined,
        status: 400,
      },
    );

    await raw(
      url,
      "tools/list",
      {},
      { "io.modelcontextprotocol/protocolVersion": NEW },
    );
    assert.equal(log.at(-1).era, "reject");
    assert.equal(log.at(-1).refusal, "envelope -32602");

    const client = await oldClient(url);
    await client.callTool({
      name: "toy-echo",
      arguments: { text: "keep-this-out-of-the-log" },
    });
    await client.close();
    const call = log.find((line) => line.rpc === "tools/call");
    assert.equal(call.era, "legacy");
    assert.equal(call.principal, `key:sk-…${KEY.slice(-4)}`);
    const written = JSON.stringify(log);
    assert.ok(!written.includes("keep-this-out-of-the-log"));
    assert.ok(!written.includes("toy-echo"));
    assert.ok(!written.includes(KEY));

    // A request nobody was let in for is still described.
    await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "MCP-Protocol-Version": NEW,
      },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "x".repeat(500) }),
    });
    assert.equal(log.at(-1).status, 401);
    assert.equal(log.at(-1).protocol, NEW);
    assert.equal(log.at(-1).rpc.length, 64);
  });
});

test("a request larger than the MCP library's own limit still reaches the tool", async () => {
  // The library stops reading a body at 4 MiB. The server reads the body
  // itself, under its own limit, because files are added inline.
  const text = "x".repeat(5 * 1024 * 1024);
  for (const newProtocol of [false, true]) {
    await serving(newProtocol, async ({ url }) => {
      const client = await oldClient(url);
      const result = await client.callTool({
        name: "toy-echo",
        arguments: { text },
      });
      assert.equal(JSON.parse(result.content[0].text).length, text.length);
      await client.close();
    });
  }
  await serving(true, async ({ url }) => {
    const called = await raw(url, "tools/call", {
      name: "toy-echo",
      arguments: { text },
    });
    assert.equal(called.status, 200);
    assert.equal(
      JSON.parse(called.body.result.content[0].text).length,
      text.length,
    );
  });
});

test("the new protocol is switched on by one setting per product, and off unless it says on", () => {
  assert.equal(HttpConfig.fromEnv({}).newProtocol, false);
  assert.equal(
    HttpConfig.fromEnv({ ELEPHANT_NEW_PROTOCOL: "off" }).newProtocol,
    false,
  );
  assert.equal(
    HttpConfig.fromEnv({ ELEPHANT_NEW_PROTOCOL: " On " }).newProtocol,
    true,
  );
  const env = { TOY_NEW_PROTOCOL: "on" };
  assert.equal(HttpConfig.fromEnv(env, { prefix: "TOY" }).newProtocol, true);
  assert.equal(HttpConfig.fromEnv(env).newProtocol, false);
  assert.throws(
    () => HttpConfig.fromEnv({ ELEPHANT_NEW_PROTOCOL: "yes" }),
    /Invalid ELEPHANT_NEW_PROTOCOL: yes \(use on or off\)/,
  );
});
