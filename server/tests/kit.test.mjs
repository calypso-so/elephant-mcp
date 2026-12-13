import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import * as kit from "@calypsohq/elephant-mcp-server/kit";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

// The kit is what another Calypso MCP server builds on. These tests stand one
// up from the kit alone: a group, a tool, a preset and an endpoint that know
// nothing about Elephant.

const {
  ApiKeyStrategy,
  BearerAuthenticator,
  HttpConfig,
  HttpServer,
  McpTool,
  ProtectedResourceMetadata,
  RateLimiter,
  StatelessMcpEndpoint,
  ToolGroup,
  ToolLogger,
  ToolPreset,
  ToolRegistrar,
} = kit;

const look = ToolGroup.define({
  id: "look",
  scope: "toy:read",
  can: "look things up",
  cannot: "",
});

class EchoTool extends McpTool {
  name = "toy-echo";
  title = "Echo";
  description = "Says back what it was told.";
  inputSchema = { text: z.string() };
  group = look;
  annotations = {
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: false,
  };
  failure = "Could not echo.";

  async run(args, context) {
    if (args.text === "boom") throw new Error("nothing to echo");
    if (args.text === "picture") {
      // One PNG byte run: the kit passes bytes through, it does not draw.
      return {
        json: { said: args.text },
        image: {
          data: Buffer.from([0x89, 0x50, 0x4e, 0x47]),
          mimeType: "image/png",
        },
      };
    }
    return { json: { said: args.text, by: context.who } };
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
  documentationUrl: "https://example.test/toy",
  composeInstructions: (about, groups) =>
    `${about} It has ${groups.length} group.`,
});

function toyServer(reports = []) {
  const server = new McpServer(
    { name: preset.serverName, version: "0" },
    { capabilities: { logging: {} } },
  );
  const context = { log: new ToolLogger(server, "key:test"), who: "toy" };
  for (const tool of preset.toolsFor(kit.GrantScopes.everything())) {
    ToolRegistrar.register(server, tool, context, (report) =>
      reports.push(report),
    );
  }
  return server;
}

test("the package exports the kit under its own name, and nothing else", () => {
  assert.deepEqual(Object.keys(kit).sort(), [
    "ApiKeyStrategy",
    "AuthChallenge",
    "BearerAuthenticator",
    "CARD_MIME_TYPE",
    "CalypsoApiClient",
    "CalypsoApiError",
    "CardRegistrar",
    "ErrorView",
    "GrantScopes",
    "HostAbilities",
    "HttpConfig",
    "HttpServer",
    "JwtGrantStrategy",
    "McpCard",
    "McpTool",
    "NoUsageNotices",
    "PostBudget",
    "ProtectedResourceMetadata",
    "RateLimiter",
    "SlackUsageNotices",
    "StatelessMcpEndpoint",
    "TokenCipher",
    "ToolGroup",
    "ToolLogger",
    "ToolPreset",
    "ToolRegistrar",
    "asRecord",
    "numberOrUndefined",
    "plainText",
    "present",
    "trimmedString",
  ]);
});

test("a tool from another product is listed and called as it describes itself", async () => {
  const reports = [];
  const server = toyServer(reports);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "kit-test", version: "0" });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);

  const { tools } = await client.listTools();
  assert.deepEqual(
    tools.map((tool) => tool.name),
    ["toy-echo"],
  );
  assert.equal(tools[0].annotations.readOnlyHint, true);

  const said = await client.callTool({
    name: "toy-echo",
    arguments: { text: "hi" },
  });
  assert.deepEqual(JSON.parse(said.content[0].text), { said: "hi", by: "toy" });

  const failed = await client.callTool({
    name: "toy-echo",
    arguments: { text: "boom" },
  });
  assert.equal(failed.isError, true);
  assert.equal(
    failed.content[0].text,
    "Error: Could not echo. nothing to echo",
  );

  assert.deepEqual(
    reports.map((report) => [report.tool, report.outcome]),
    [
      ["toy-echo", "ok"],
      ["toy-echo", "error"],
    ],
  );

  // A tool with a picture: the image block comes first, the words after it,
  // and the bytes travel as base64.
  const shown = await client.callTool({
    name: "toy-echo",
    arguments: { text: "picture" },
  });
  assert.deepEqual(
    shown.content.map((block) => block.type),
    ["image", "text"],
  );
  assert.equal(shown.content[0].mimeType, "image/png");
  assert.equal(shown.content[0].data, "iVBORw==");
  assert.deepEqual(JSON.parse(shown.content[1].text), { said: "picture" });
  await client.close();
});

// --- cards: a page a host draws beside a tool's result (MCP Apps) -------------

const { CARD_MIME_TYPE, CardRegistrar, HostAbilities, McpCard } = kit;

class ToyCard extends McpCard {
  uri = "ui://toy/board-v1.html";
  name = "Toy board";
  description = "Shows the toy board.";
  domain = "https://toy.example.test";
  reads = 0;
  html() {
    this.reads += 1;
    return "<!doctype html><title>Toy board</title>";
  }
}

const SECRET = "only-the-card-may-see-this";

/** A tool for everyone that names a card, and hands it something the model does not read. */
class BoardTool extends EchoTool {
  name = "toy-board";
  constructor(card) {
    super();
    this.card = card;
  }
  async run(args) {
    if (args.text === "boom") throw new Error("no board");
    return {
      json: { state: "ready" },
      structured: { state: "ready" },
      forCard: { board: { secret: SECRET } },
    };
  }
}

/** A tool only the card may call. */
class RefreshTool extends BoardTool {
  name = "toy-board-refresh";
  audience = "card";
  async run() {
    return { text: "still ready", forCard: { board: { secret: SECRET } } };
  }
}

class FileTool extends EchoTool {
  name = "toy-file";
  inputSchema = { text: z.string(), file: z.string().optional() };
  fileParams = ["file"];
}

async function connected(tools, reports = []) {
  const server = new McpServer(
    { name: "toy", version: "0" },
    { capabilities: { logging: {} } },
  );
  const context = { log: new ToolLogger(server, "key:test"), who: "toy" };
  for (const tool of tools) {
    ToolRegistrar.register(server, tool, context, (report) =>
      reports.push(report),
    );
  }
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "kit-test", version: "0" });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return client;
}

test("a tool that says nothing about cards is listed exactly as it was before cards", async () => {
  const reports = [];
  const client = await connected([new EchoTool(), new FileTool()], reports);
  const { tools } = await client.listTools();
  const [echo, file] = tools;
  assert.equal(echo._meta, undefined);
  assert.deepEqual(file._meta, { "openai/fileParams": ["file"] });
  // No card, so the server offers no resources at all.
  assert.equal(client.getServerCapabilities().resources, undefined);

  const said = await client.callTool({
    name: "toy-echo",
    arguments: { text: "hi" },
  });
  assert.equal(said._meta, undefined);
  assert.equal(reports[0].audience, "everyone");
  await client.close();
});

test("a tool's card is published with it, once, as a host expects to find it", async () => {
  const card = new ToyCard();
  const client = await connected([new BoardTool(card), new RefreshTool(card)]);

  const { tools } = await client.listTools();
  const byName = Object.fromEntries(tools.map((tool) => [tool.name, tool]));
  assert.deepEqual(byName["toy-board"]._meta, {
    ui: { resourceUri: card.uri },
  });
  // The card's own tool: the host calls it for the card and hides it from the model.
  assert.deepEqual(byName["toy-board-refresh"]._meta, {
    ui: { resourceUri: card.uri, visibility: ["app"] },
  });

  const expected = {
    ui: {
      // Nothing is listed, so the card may load and call nothing by itself.
      csp: { connectDomains: [], resourceDomains: [] },
      domain: "https://toy.example.test",
      prefersBorder: true,
    },
  };
  const { resources } = await client.listResources();
  assert.equal(resources.length, 1);
  assert.equal(resources[0].uri, card.uri);
  assert.equal(resources[0].mimeType, CARD_MIME_TYPE);
  assert.equal(resources[0].description, "Shows the toy board.");
  assert.deepEqual(resources[0]._meta, expected);

  const read = await client.readResource({ uri: card.uri });
  assert.deepEqual(read.contents, [
    {
      uri: card.uri,
      mimeType: CARD_MIME_TYPE,
      text: "<!doctype html><title>Toy board</title>",
      _meta: expected,
    },
  ]);
  // The page is asked for when a host reads it, not when the server is built.
  assert.equal(card.reads, 1);
  await client.close();
});

test("what a tool hands its card travels beside the answer, never inside it", async () => {
  const reports = [];
  const card = new ToyCard();
  const client = await connected(
    [new BoardTool(card), new RefreshTool(card)],
    reports,
  );

  const shown = await client.callTool({
    name: "toy-board",
    arguments: { text: "show" },
  });
  assert.deepEqual(shown._meta, { board: { secret: SECRET } });
  const visible = JSON.stringify({
    content: shown.content,
    structuredContent: shown.structuredContent,
  });
  assert.equal(visible.includes(SECRET), false);
  assert.deepEqual(shown.structuredContent, { state: "ready" });

  // A text answer carries it the same way.
  const refreshed = await client.callTool({
    name: "toy-board-refresh",
    arguments: { text: "again" },
  });
  assert.deepEqual(refreshed.content, [{ type: "text", text: "still ready" }]);
  assert.deepEqual(refreshed._meta, { board: { secret: SECRET } });

  // A failure hands the card nothing.
  const failed = await client.callTool({
    name: "toy-board",
    arguments: { text: "boom" },
  });
  assert.equal(failed.isError, true);
  assert.equal(failed._meta, undefined);

  // Whoever hears about calls can tell the card's from a person's.
  assert.deepEqual(
    reports.map((report) => [report.tool, report.audience, report.outcome]),
    [
      ["toy-board", "everyone", "ok"],
      ["toy-board-refresh", "card", "ok"],
      ["toy-board", "everyone", "error"],
    ],
  );
  await client.close();
});

test("a card says what it may reach, and a card a host would refuse is refused first", () => {
  class Reaching extends ToyCard {
    loads = {
      connectDomains: ["https://api.toy.example.test"],
      frameDomains: ["https://app.toy.example.test"],
    };
    prefersBorder = false;
  }
  assert.deepEqual(new Reaching().meta(), {
    ui: {
      csp: {
        connectDomains: ["https://api.toy.example.test"],
        resourceDomains: [],
        frameDomains: ["https://app.toy.example.test"],
      },
      domain: "https://toy.example.test",
      prefersBorder: false,
    },
  });

  const wrong = (changes) => Object.assign(new ToyCard(), changes);
  assert.throws(
    () => CardRegistrar.check(wrong({ uri: "https://toy.example.test/card" })),
    /address starts with ui:\/\//,
  );
  assert.throws(() => CardRegistrar.check(wrong({ uri: "ui://" })), /address/);
  for (const domain of [
    "toy.example.test",
    "http://toy.example.test",
    "https://toy.example.test/app",
    "https://toy.example.test/",
  ]) {
    assert.throws(
      () => CardRegistrar.check(wrong({ domain })),
      /https origin with no path/,
      domain,
    );
  }
  assert.doesNotThrow(() => CardRegistrar.check(new ToyCard()));
});

test("a host draws cards only when it said so; a host not heard from is not known", () => {
  assert.equal(HostAbilities.UNKNOWN.showsCards, undefined);
  assert.equal(HostAbilities.declared(undefined), HostAbilities.UNKNOWN);
  assert.equal(HostAbilities.declared("cards"), HostAbilities.UNKNOWN);
  const extensions = (types) => ({
    extensions: { "io.modelcontextprotocol/ui": { mimeTypes: types } },
  });
  assert.equal(
    HostAbilities.declared(extensions([CARD_MIME_TYPE])).showsCards,
    true,
  );
  // It connected and declared something else, or nothing: it does not.
  assert.equal(
    HostAbilities.declared(extensions(["text/html"])).showsCards,
    false,
  );
  assert.equal(HostAbilities.declared({}).showsCards, false);
  assert.equal(
    HostAbilities.declared({ extensions: { other: {} } }).showsCards,
    false,
  );
});

test("a preset words its instructions its own way when it brings a composer", () => {
  assert.equal(
    preset.instructionsFor(kit.GrantScopes.everything()),
    "A toy server. It has 1 group.",
  );
});

test("a preset describes itself as a protected resource, with its own documentation", () => {
  const metadata = new ProtectedResourceMetadata(
    "https://toy.example.test",
    "https://login.example.test",
  );
  assert.equal(
    metadata.urlFor(preset),
    "https://toy.example.test/.well-known/oauth-protected-resource/mcp",
  );
  assert.deepEqual(metadata.documentFor(preset), {
    resource: "https://toy.example.test/mcp",
    authorization_servers: ["https://login.example.test"],
    scopes_supported: ["toy:read"],
    bearer_methods_supported: ["header"],
    resource_name: "Toy by Calypso",
    resource_documentation: "https://example.test/toy",
  });
});

test("the config reads another product's env names, and Elephant's by default", () => {
  const env = {
    TOY_PUBLIC_BASE_URL: "https://toy.example.test/",
    TOY_TOKEN_ENC_KEY: "toy-key",
    TOY_REQUESTS_PER_MINUTE: "7",
    ELEPHANT_PUBLIC_BASE_URL: "https://elephant.example.test",
  };
  const toy = HttpConfig.fromEnv(env, { prefix: "TOY" });
  assert.equal(toy.publicBaseUrl, "https://toy.example.test");
  assert.equal(toy.tokenEncKey, "toy-key");
  assert.equal(toy.requestsPerMinute, 7);
  assert.equal(
    HttpConfig.fromEnv(env).publicBaseUrl,
    "https://elephant.example.test",
  );
  assert.equal(
    HttpConfig.fromEnv({}, { prefix: "TOY", publicBaseUrl: "https://t.test" })
      .publicBaseUrl,
    "https://t.test",
  );
  assert.equal(HttpConfig.fromEnv({}).publicBaseUrl, "https://mcp.calypso.so");
});

test("an endpoint built on the kit refuses, then serves, without any Elephant code", async () => {
  class ToyEndpoint extends StatelessMcpEndpoint {
    async serverFor() {
      return toyServer();
    }
  }
  const metadata = new ProtectedResourceMetadata(
    "https://toy.example.test",
    "https://login.example.test",
  );
  const http = new HttpServer({
    endpoints: [
      new ToyEndpoint({
        preset,
        authenticator: new BearerAuthenticator([new ApiKeyStrategy()], (p) =>
          metadata.urlFor(p),
        ),
        limiter: new RateLimiter(100),
      }),
    ],
    metadata,
    maxBodyBytes: 1024 * 1024,
    version: "0.0.0-test",
  });
  const node = createServer((req, res) => void http.route(req, res));
  await new Promise((resolve) => node.listen(0, "127.0.0.1", resolve));
  const base = `http://127.0.0.1:${node.address().port}`;
  const initialize = {
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: {
      protocolVersion: "2025-06-18",
      capabilities: {},
      clientInfo: { name: "kit-test", version: "0" },
    },
  };
  const post = (headers) =>
    fetch(`${base}/mcp`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        accept: "application/json, text/event-stream",
        ...headers,
      },
      body: JSON.stringify(initialize),
    });
  try {
    const refused = await post({});
    assert.equal(refused.status, 401);
    assert.match(
      refused.headers.get("www-authenticate"),
      /resource_metadata="https:\/\/toy\.example\.test\/\.well-known\/oauth-protected-resource\/mcp"/,
    );
    await refused.text();

    const served = await post({
      authorization: "Bearer sk-0123456789abcdef0123",
    });
    assert.equal(served.status, 200);
    assert.match(await served.text(), /"name":"toy"/);
  } finally {
    await new Promise((resolve) => node.close(resolve));
  }
});
