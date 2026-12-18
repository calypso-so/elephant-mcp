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

// A tool can put a question to the person through their own app, and go on
// only with their answer. These tests stand a toy endpoint up from the kit
// alone and call it as an app would: one that shows such questions, one that
// does not, and one on the handshake protocol, which is never asked.

const {
  ApiKeyStrategy,
  BearerAuthenticator,
  GrantScopes,
  HttpServer,
  McpServer,
  McpTool,
  ProtectedResourceMetadata,
  RateLimiter,
  StatelessMcpEndpoint,
  ToolGroup,
  ToolLogger,
  ToolPreset,
  ToolRegistrar,
  ToolRound,
} = kit;

const KEY = "sk-0123456789abcdef0123";
const NEW = "2026-07-28";

const post = ToolGroup.define({
  id: "post",
  scope: "toy:post",
  can: "post a note",
  cannot: "",
});

/** What the person is asked: the note, in a box they can change. */
const fieldsFor = (note) => ({
  note: z.string().min(1).max(40).default(note).describe("The note."),
});

/** Posts a note, but only once the person has said so in their own app. */
class PostTool extends McpTool {
  constructor(asks) {
    super();
    // What the tool does for this caller is what its listing says.
    this.title = asks ? "Post a note, once you confirm" : "Draft a note";
    this.annotations = {
      readOnlyHint: !asks,
      destructiveHint: false,
      openWorldHint: false,
    };
  }

  name = "toy-post";
  description = "Posts a note once the person confirms it.";
  inputSchema = { note: z.string().trim().min(1).describe("The note.") };
  group = post;
  failure = "Could not post.";

  async run(args, context, round) {
    const fields = fieldsFor(args.note);
    const answer = round.answer("confirm", fields);
    if (answer.kind === "accepted") {
      // The state went out with the question and came back with the answer.
      if (round.state !== `asked:${args.note}`) throw new Error("Not ours.");
      context.posted.push(answer.content.note);
      return { json: { posted: answer.content.note } };
    }
    if (answer.kind === "declined" || answer.kind === "cancelled") {
      return { json: { posted: null, why: answer.kind } };
    }
    if (!round.canAsk && !args.note.startsWith("ask anyway")) {
      return { json: { posted: null, why: "cannot_ask" } };
    }
    return {
      ask: {
        key: "confirm",
        message: `Post "${args.note}"?`,
        fields,
        state: `asked:${args.note}`,
      },
    };
  }
}

const preset = new ToolPreset({
  id: "toy",
  path: "/mcp",
  serverName: "toy",
  displayName: "Toy by Calypso",
  instructions: "A toy server.",
  scope: post.scope,
  tools: [new PostTool(false)],
});

/** Everything posted, and every call the endpoint was told about. */
const posted = [];
const reports = [];

class ToyEndpoint extends StatelessMcpEndpoint {
  async serverFor(credential, caller) {
    const server = new McpServer(
      { name: preset.serverName, version: "0" },
      { capabilities: { logging: {} }, instructions: "A toy server." },
    );
    const context = {
      log: new ToolLogger(server, credential.principal),
      posted,
    };
    assert.equal(preset.toolsFor(GrantScopes.everything()).length, 1);
    ToolRegistrar.register(
      server,
      new PostTool(caller.asks),
      context,
      (report) => reports.push(report),
    );
    return server;
  }
}

async function serving(run) {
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
        limiter: new RateLimiter(1000),
        newProtocol: true,
      }),
    ],
    metadata,
    maxBodyBytes: 16 * 1024 * 1024,
    version: "0.0.0-test",
    log: () => {},
  });
  const node = createServer((req, res) => void http.route(req, res));
  await new Promise((resolve) => node.listen(0, "127.0.0.1", resolve));
  posted.length = 0;
  reports.length = 0;
  try {
    await run(`http://127.0.0.1:${node.address().port}/mcp`);
  } finally {
    await new Promise((resolve) => node.close(resolve));
  }
}

const authorized = { headers: { Authorization: `Bearer ${KEY}` } };

/** An app on the new protocol. `answer` is what its person does when asked. */
async function appThat(url, answer) {
  const asked = [];
  const client = new NewClient(
    { name: "asking-app", version: "0" },
    {
      versionNegotiation: { mode: "auto" },
      capabilities: answer ? { elicitation: { form: {} } } : {},
    },
  );
  if (answer) {
    client.setRequestHandler("elicitation/create", async (request) => {
      asked.push(request.params);
      return answer(request.params);
    });
  }
  await client.connect(
    new NewHttpTransport(new URL(url), { requestInit: authorized }),
  );
  return { client, asked };
}

const said = (result) => JSON.parse(result.content[0].text);

test("an app that shows questions is asked, and the tool goes on with the answer", async () => {
  await serving(async (url) => {
    const { client, asked } = await appThat(url, (question) => ({
      action: "accept",
      // The person changes the note before accepting it.
      content: { note: `${question.requestedSchema.properties.note.default}!` },
    }));
    assert.equal(client.getProtocolEra(), "modern");
    const result = await client.callTool({
      name: "toy-post",
      arguments: { note: "hello" },
    });
    assert.deepEqual(said(result), { posted: "hello!" });
    assert.deepEqual(posted, ["hello!"]);
    // One question, with the note as the box opens: nothing else was asked.
    assert.equal(asked.length, 1);
    assert.equal(asked[0].message, 'Post "hello"?');
    assert.deepEqual(asked[0].requestedSchema.properties.note, {
      type: "string",
      minLength: 1,
      maxLength: 40,
      default: "hello",
      description: "The note.",
    });
    // Two calls were reported: the one that asked, and the one that posted.
    assert.deepEqual(
      reports.map((report) => [report.outcome, report.asked ?? false]),
      [
        ["ok", true],
        ["ok", false],
      ],
    );
    await client.close();
  });
});

test("the tool is listed for each caller as it will behave for them", async () => {
  await serving(async (url) => {
    const listed = async (client) => {
      const { tools } = await client.listTools();
      await client.close();
      return [tools[0].title, tools[0].annotations.readOnlyHint];
    };
    const asking = await appThat(url, () => ({ action: "decline" }));
    assert.deepEqual(await listed(asking.client), [
      "Post a note, once you confirm",
      false,
    ]);
    const plain = await appThat(url, null);
    assert.deepEqual(await listed(plain.client), ["Draft a note", true]);
    // The handshake protocol says what an app shows once, at the handshake,
    // and this endpoint keeps nothing from it: such a caller is never asked.
    const old = new OldClient(
      { name: "old-app", version: "0" },
      { capabilities: { elicitation: {} } },
    );
    await old.connect(
      new OldHttpTransport(new URL(url), { requestInit: authorized }),
    );
    assert.deepEqual(await listed(old), ["Draft a note", true]);
  });
});

test("declining, or closing the question, posts nothing", async () => {
  await serving(async (url) => {
    for (const action of ["decline", "cancel"]) {
      const { client } = await appThat(url, () => ({ action }));
      const result = await client.callTool({
        name: "toy-post",
        arguments: { note: "hello" },
      });
      assert.deepEqual(said(result), {
        posted: null,
        why: action === "decline" ? "declined" : "cancelled",
      });
      await client.close();
    }
    assert.deepEqual(posted, []);
  });
});

test("an answer that does not keep to the form is no answer", async () => {
  await serving(async (url) => {
    let times = 0;
    const { client, asked } = await appThat(url, () => {
      times += 1;
      // Too long the first time; the tool asks again, and then it fits.
      return {
        action: "accept",
        content: { note: times === 1 ? "x".repeat(41) : "short" },
      };
    });
    const result = await client.callTool({
      name: "toy-post",
      arguments: { note: "hello" },
    });
    assert.deepEqual(said(result), { posted: "short" });
    assert.equal(asked.length, 2);
    await client.close();
  });
});

test("an app that shows no questions is never asked", async () => {
  await serving(async (url) => {
    const { client } = await appThat(url, null);
    assert.equal(client.getProtocolEra(), "modern");
    const result = await client.callTool({
      name: "toy-post",
      arguments: { note: "hello" },
    });
    assert.deepEqual(said(result), { posted: null, why: "cannot_ask" });

    // A tool that asks all the same has failed, in words, and not left the
    // call waiting for an answer nobody can give.
    const failed = await client.callTool({
      name: "toy-post",
      arguments: { note: "ask anyway" },
    });
    assert.equal(failed.isError, true);
    assert.match(failed.content[0].text, /^Error: Could not post\./);
    assert.deepEqual(posted, []);
    await client.close();
  });
});

test("a caller on the handshake protocol is never asked, whatever it says it shows", async () => {
  await serving(async (url) => {
    const client = new OldClient(
      { name: "old-app", version: "0" },
      { capabilities: { elicitation: {} } },
    );
    await client.connect(
      new OldHttpTransport(new URL(url), { requestInit: authorized }),
    );
    const result = await client.callTool({
      name: "toy-post",
      arguments: { note: "hello" },
    });
    assert.deepEqual(said(result), { posted: null, why: "cannot_ask" });
    assert.deepEqual(posted, []);
    await client.close();
  });
});

test("on the wire, a question is an unfinished result that carries the state", async () => {
  await serving(async (url) => {
    const call = (params, capabilities) =>
      fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "application/json, text/event-stream",
          Authorization: `Bearer ${KEY}`,
          "MCP-Protocol-Version": NEW,
          "Mcp-Method": "tools/call",
          "Mcp-Name": "toy-post",
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 7,
          method: "tools/call",
          params: {
            name: "toy-post",
            arguments: { note: "hello" },
            ...params,
            _meta: {
              "io.modelcontextprotocol/protocolVersion": NEW,
              "io.modelcontextprotocol/clientInfo": {
                name: "raw",
                version: "0",
              },
              "io.modelcontextprotocol/clientCapabilities": capabilities,
            },
          },
        }),
      }).then((response) => response.json());

    const shows = { elicitation: {} };
    const question = (await call({}, shows)).result;
    assert.equal(question.resultType, "input_required");
    assert.equal(question.requestState, "asked:hello");
    assert.equal(question.inputRequests.confirm.method, "elicitation/create");
    assert.equal(question.content, undefined);
    assert.deepEqual(posted, []);

    // The answer arrives as a new request, to a server built for it alone.
    const done = await call(
      {
        inputResponses: {
          confirm: { action: "accept", content: { note: "hello" } },
        },
        requestState: question.requestState,
      },
      shows,
    );
    assert.deepEqual(said(done.result), { posted: "hello" });

    // State that is not what went out is the tool's to refuse.
    const forged = await call(
      {
        inputResponses: {
          confirm: { action: "accept", content: { note: "hello" } },
        },
        requestState: "asked:something else",
      },
      shows,
    );
    assert.equal(forged.result.isError, true);
    assert.deepEqual(posted, ["hello"]);
  });
});

test("a round can be described without a protocol under it", () => {
  const fields = fieldsFor("hello");
  assert.deepEqual(ToolRound.PLAIN.answer("confirm", fields), { kind: "none" });
  assert.equal(ToolRound.PLAIN.canAsk, false);
  const round = ToolRound.with({
    canAsk: true,
    state: "kept",
    answers: { confirm: { action: "accept", content: {} } },
  });
  assert.equal(round.state, "kept");
  // An empty answer takes the field's default: the box as it opened.
  assert.deepEqual(round.answer("confirm", fields), {
    kind: "accepted",
    content: { note: "hello" },
  });
  assert.deepEqual(round.answer("other", fields), { kind: "none" });
});
