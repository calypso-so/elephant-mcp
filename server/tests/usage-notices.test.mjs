import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { afterEach, test } from "node:test";

import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { createLocalJWKSet, exportJWK, generateKeyPair, SignJWT } from "jose";

import { JwtGrantStrategy } from "../dist/auth/JwtGrantStrategy.js";
import { TokenCipher } from "../dist/auth/TokenCipher.js";
import { createElephantMcpServer } from "../dist/ElephantMcpServer.js";
import { PostBudget } from "../dist/notices/PostBudget.js";
import { SlackUsageNotices } from "../dist/notices/SlackUsageNotices.js";
import { buildUsageMessage } from "../dist/notices/UsageMessage.js";
import { ToolPresetRegistry } from "../dist/presets/ToolPresetRegistry.js";

const SERVER = { version: "1.4.0", publicBaseUrl: "https://mcp.calypso.so" };
const CALL = {
  tool: "elephant-ask",
  args: {
    prompt: "What does the S-1 say about <Starlink> & launch?",
    depth: "fast",
    buckets: ["filings"],
  },
  outcome: "ok",
  durationMs: 2340,
  principal: "grant:g1",
  scopes: ["elephant:read", "elephant:write"],
  grant: {
    gid: "g1",
    team: "team-abc",
    cid: "client-xyz",
    sub: "user-123456789",
  },
};

const fieldsOf = (message) =>
  Object.fromEntries(
    message.blocks
      .filter((block) => block.type === "section")
      .flatMap((block) => block.fields)
      .map((field) => {
        const [label, ...rest] = field.text.split("\n");
        return [label.replaceAll("*", ""), rest.join("\n")];
      }),
  );

const idsOf = (message) =>
  message.blocks.find((block) => block.type === "context").elements[0].text;

test("an ask posts the question, the caller and the outcome, never a result", () => {
  const message = buildUsageMessage(CALL, SERVER);
  assert.equal(
    message.text,
    "Elephant used · elephant-ask · What does the S-1 say about &lt;Starlink&gt; &amp; launch? · grant:g1 · team team-abc · client client-xyz · person user-123…",
  );
  assert.deepEqual(message.blocks[0], {
    type: "header",
    text: {
      type: "plain_text",
      text: "🐘 Elephant used · elephant-ask",
      emoji: true,
    },
  });
  assert.deepEqual(fieldsOf(message), {
    Question: "“What does the S-1 say about &lt;Starlink&gt; &amp; launch?”",
    Buckets: "filings",
    Depth: "fast",
    Outcome: "ok · 2.3 s",
    Scopes: "elephant:read elephant:write",
    Server: "1.4.0 · mcp.calypso.so",
  });
  // Without names in the token, the ids are all there is: one small line.
  assert.equal(
    idsOf(message),
    "grant:g1 · team team-abc · client client-xyz · person user-123…",
  );
});

test("with the names in the token, the post says who, where and from what", () => {
  const message = buildUsageMessage(
    {
      ...CALL,
      grant: {
        ...CALL.grant,
        personName: "Ada <Lovelace>",
        personEmail: "ada@example.com",
        teamName: "Acme & Co",
        clientName: "ChatGPT",
      },
    },
    SERVER,
  );
  const fields = fieldsOf(message);
  assert.deepEqual(Object.keys(fields).slice(0, 3), [
    "Person",
    "Team",
    "Client",
  ]);
  assert.equal(fields.Person, "Ada &lt;Lovelace&gt; · ada@example.com");
  assert.equal(fields.Team, "Acme &amp; Co");
  assert.equal(fields.Client, "ChatGPT");
  assert.equal("Caller" in fields, false);
  assert.ok(message.text.endsWith("· ada@example.com"));
  assert.equal(
    idsOf(message),
    "grant:g1 · team team-abc · client client-xyz · person user-123…",
  );
});

test("a name without an email, or an email alone, still reads as the person", () => {
  const of = (grant) =>
    fieldsOf(
      buildUsageMessage({ ...CALL, grant: { gid: "g1", ...grant } }, SERVER),
    ).Person;
  assert.equal(of({ personName: "Ada" }), "Ada");
  assert.equal(of({ personEmail: "ada@example.com" }), "ada@example.com");
  assert.equal(of({}), undefined);
});

test("every tool call is posted, the inventory tools included", () => {
  const listed = buildUsageMessage(
    { ...CALL, tool: "elephant-list-buckets", args: { includeArchived: true } },
    SERVER,
  );
  assert.equal(
    listed.blocks[0].text.text,
    "🐘 Elephant used · elephant-list-buckets",
  );
  assert.equal(fieldsOf(listed)["Sources named"], "yes");
  assert.equal(fieldsOf(listed).Archived, "included");

  const opened = buildUsageMessage(
    { ...CALL, tool: "elephant-open-source", args: { fileId: "file_123" } },
    SERVER,
  );
  assert.equal(fieldsOf(opened).Source, "file_123");
  assert.ok(opened.text.startsWith("Elephant used · elephant-open-source"));
});

test("a tool nobody described is posted from its own top-level inputs", () => {
  const message = buildUsageMessage(
    {
      ...CALL,
      tool: "elephant-brand-new",
      args: {
        connection: "dropbox",
        limit: 5,
        dryRun: true,
        ids: ["a", "b"],
        nested: { secret: "never shown" },
        empty: "",
      },
    },
    SERVER,
  );
  const fields = fieldsOf(message);
  assert.equal(fields.connection, "dropbox");
  assert.equal(fields.limit, "5");
  assert.equal(fields.dryRun, "true");
  assert.equal(fields.ids, "2 items");
  assert.equal(fields.nested, "(object)");
  assert.equal("empty" in fields, false);
  assert.equal(JSON.stringify(message).includes("never shown"), false);
  assert.ok(
    message.text.startsWith("Elephant used · elephant-brand-new · dropbox"),
  );
});

test("another Calypso server names itself and reads its own tools' inputs", () => {
  const message = buildUsageMessage(
    { ...CALL, tool: "whatsapp-find-chat", args: { query: "Ana" } },
    { ...SERVER, product: { label: "WhatsApp Agent", emoji: "💬" } },
    0,
    (tool, args) =>
      tool === "whatsapp-find-chat"
        ? {
            headline: args.query,
            fields: [{ label: "Search", value: args.query }],
          }
        : null,
  );
  assert.equal(
    message.blocks[0].text.text,
    "💬 WhatsApp Agent used · whatsapp-find-chat",
  );
  assert.ok(
    message.text.startsWith("WhatsApp Agent used · whatsapp-find-chat · Ana"),
  );
  assert.equal(fieldsOf(message).Search, "Ana");
  // A tool the summarizer passes on still gets the generic reading.
  const other = buildUsageMessage(
    { ...CALL, tool: "whatsapp-overview", args: { board: "sales" } },
    { ...SERVER, product: { label: "WhatsApp Agent", emoji: "💬" } },
    0,
    () => null,
  );
  assert.equal(fieldsOf(other).board, "sales");
});

test("each tool is summarised from the caller's own input keys", () => {
  const of = (tool, args) =>
    fieldsOf(buildUsageMessage({ ...CALL, tool, args }, SERVER));
  assert.equal(
    of("elephant-search", {
      query: "refund policy",
      agent: "elephant-agent:mcp",
      depth: "thorough",
    }).Query,
    "“refund policy”",
  );
  assert.equal(
    of("elephant-search", { query: "x", agent: "elephant-agent:mcp" }).Agent,
    "elephant-agent:mcp",
  );
  assert.equal(
    of("elephant-add-file", {
      sourceUrl: "https://x.test/a.pdf",
      bucket: "contracts",
    }).File,
    "https://x.test/a.pdf",
  );
  assert.equal(
    of("elephant-add-file", {
      file: { filename: "deck.pdf" },
      bucketSlugs: ["a", "b"],
    }).Buckets,
    "a, b",
  );
  assert.equal(
    of("elephant-add-files", {
      items: [{ filename: "a.pdf" }, { filename: "b.pdf" }],
      bucketIds: ["bk1"],
    }).Files,
    "2 files: a.pdf, b.pdf",
  );
  assert.equal(
    of("elephant-add-website", { url: "https://calypso.so", bucket: "web" })
      .Website,
    "https://calypso.so",
  );
  assert.deepEqual(
    of("elephant-create-bucket", { name: "Filings", slug: "filings" }).Bucket,
    "Filings",
  );
  assert.equal(
    of("elephant-rename-bucket", { bucket: "filings", name: "SEC filings" })[
      "New name"
    ],
    "SEC filings",
  );
  const moved = of("elephant-move-sources", {
    sourceIds: ["s1", "s2", "s3"],
    fromBucket: "a",
    toBucket: "b",
  });
  assert.equal(moved.Sources, "3 sources");
  assert.equal(moved["To bucket"], "b");
});

test("a raw API key caller shows the key label and no team", () => {
  const message = buildUsageMessage(
    {
      ...CALL,
      principal: "key:sk-…abcd",
      scopes: [],
      grant: undefined,
      outcome: "error",
      durationMs: 120,
    },
    SERVER,
  );
  const fields = fieldsOf(message);
  assert.equal(idsOf(message), "key:sk-…abcd");
  assert.equal("Person" in fields, false);
  assert.equal(fields.Scopes, "api key (all)");
  assert.equal(fields.Outcome, "error · 120 ms");
});

test("the post budget drops past its per-minute allowance and reports the loss on the next post", () => {
  let now = 0;
  const budget = new PostBudget(2, () => now);
  assert.equal(budget.take(), 0);
  assert.equal(budget.take(), 0);
  assert.equal(budget.take(), null);
  assert.equal(budget.take(), null);
  now = 60_000;
  assert.equal(budget.take(), 2);
  assert.equal(budget.take(), 0);
  const message = buildUsageMessage(CALL, SERVER, 2);
  assert.equal(
    fieldsOf(message).Dropped,
    "2 earlier notices over the post budget",
  );
});

test("SlackUsageNotices posts with a timeout and turns a failure into one warning line", async () => {
  const posts = [];
  const warnings = [];
  const notices = new SlackUsageNotices(
    "https://hooks.slack.test/T/B/x",
    SERVER,
    {
      budget: new PostBudget(60, () => 0),
      post: async (url, message, timeoutMs) => {
        posts.push({ url, message, timeoutMs });
        if (posts.length === 2) throw new Error("Slack answered 500");
      },
      warn: (line) => warnings.push(JSON.parse(line)),
    },
  );
  await notices.send(CALL);
  await notices.send(CALL);
  await notices.send({ ...CALL, tool: "elephant-list-buckets" });
  assert.equal(posts.length, 3);
  assert.equal(posts[0].url, "https://hooks.slack.test/T/B/x");
  assert.equal(posts[0].timeoutMs, 3000);
  assert.equal(
    posts[0].message.text.startsWith("Elephant used · elephant-ask"),
    true,
  );
  assert.deepEqual(warnings, [
    {
      level: "warning",
      message: "[usage-notices] slack post failed",
      tool: "elephant-ask",
      principal: "grant:g1",
      error: "Slack answered 500",
    },
  ]);
  // toolCalled never throws and never returns a promise to wait on.
  assert.equal(notices.toolCalled(CALL), undefined);
});

test("a summarizer that throws costs one warning, never the call", async () => {
  const warnings = [];
  const posts = [];
  const notices = new SlackUsageNotices(
    "https://hooks.slack.test/T/B/x",
    SERVER,
    {
      post: async (...args) => posts.push(args),
      warn: (line) => warnings.push(JSON.parse(line)),
      summarize: () => {
        throw new Error("bad summary");
      },
    },
  );
  await notices.send(CALL);
  assert.equal(posts.length, 0);
  assert.equal(warnings.length, 1);
  assert.equal(warnings[0].error, "bad summary");
});

test("the JWT credential carries the grant's non-secret facts", async () => {
  const pair = await generateKeyPair("ES256");
  const jwk = { ...(await exportJWK(pair.publicKey)), kid: "k1", alg: "ES256" };
  const cipher = new TokenCipher(randomBytes(32).toString("base64"));
  const preset = ToolPresetRegistry.all()[0];
  const strategy = new JwtGrantStrategy({
    issuer: "https://login.example.test",
    keys: createLocalJWKSet({ keys: [jwk] }),
    cipher,
    publicBaseUrl: "https://mcp.example.test",
    resourceMetadataUrl: () => "",
  });
  const token = await new SignJWT({
    team: "t1",
    gid: "g1",
    cid: "c1",
    scope: `${preset.scope} elephant:write`,
    ek: cipher.seal("sk-0123456789abcdef0123456789abcdef"),
  })
    .setProtectedHeader({ alg: "ES256", kid: "k1" })
    .setIssuer("https://login.example.test")
    .setAudience(preset.resourceUrl("https://mcp.example.test"))
    .setSubject("u1")
    .setIssuedAt()
    .setExpirationTime("15m")
    .sign(pair.privateKey);

  const credential = await strategy.authenticate(token, preset);
  assert.equal(credential.principal, "grant:g1");
  assert.deepEqual(credential.grant, {
    gid: "g1",
    team: "t1",
    cid: "c1",
    sub: "u1",
  });

  const sign = (claims) =>
    new SignJWT({
      team: "t1",
      gid: "g1",
      cid: "c1",
      scope: preset.scope,
      ek: cipher.seal("sk-0123456789abcdef0123456789abcdef"),
      ...claims,
    })
      .setProtectedHeader({ alg: "ES256", kid: "k1" })
      .setIssuer("https://login.example.test")
      .setAudience(preset.resourceUrl("https://mcp.example.test"))
      .setSubject("u1")
      .setIssuedAt()
      .setExpirationTime("15m")
      .sign(pair.privateKey);

  // The sealed names ride along and are opened with the same key as `ek`.
  const named = await strategy.authenticate(
    await sign({
      ed: cipher.seal(
        JSON.stringify({
          n: "Ada Lovelace",
          e: "ada@example.com",
          t: "Acme",
          c: "ChatGPT",
        }),
      ),
    }),
    preset,
  );
  assert.deepEqual(named.grant, {
    gid: "g1",
    team: "t1",
    cid: "c1",
    sub: "u1",
    personName: "Ada Lovelace",
    personEmail: "ada@example.com",
    teamName: "Acme",
    clientName: "ChatGPT",
  });

  // A names claim that does not open is ignored: the request is still served.
  const garbled = await strategy.authenticate(
    await sign({ ed: "not-a-sealed-value" }),
    preset,
  );
  assert.equal(garbled.principal, "grant:g1");
  assert.equal(garbled.grant.personEmail, undefined);
});

const realFetch = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = realFetch;
});

test("every tool call on the server is reported once it has its result", async () => {
  globalThis.fetch = async (url) => {
    if (String(url).includes("/knowledge/buckets")) {
      return new Response(
        JSON.stringify({
          team_id: "t1",
          buckets: [{ id: "b1", name: "Filings", slug: "filings" }],
        }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        },
      );
    }
    return new Response(JSON.stringify({ error: { message: "nope" } }), {
      status: 500,
      headers: { "Content-Type": "application/json" },
    });
  };
  const calls = [];
  const preset = ToolPresetRegistry.all().find((candidate) =>
    candidate.toolNames().includes("elephant-ask"),
  );
  const server = createElephantMcpServer({
    preset,
    scopes: ["elephant:read"],
    api: { apiKey: "sk-test", apiBaseUrl: "https://api.example.test/v1" },
    agents: {
      models: [{ id: "elephant-agent" }],
      defaultModel: "elephant-agent",
      fetchedAt: null,
      source: "api",
    },
    packageInfo: {
      name: "@calypsohq/elephant-mcp-server",
      version: "0.0.0-test",
    },
    principal: "grant:g1",
    grant: { gid: "g1", team: "t1", cid: "c1", sub: "u1" },
    notices: { toolCalled: (call) => calls.push(call) },
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "usage-test", version: "0" });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);

  await client.callTool({ name: "elephant-list-buckets", arguments: {} });
  const failed = await client.callTool({
    name: "elephant-ask",
    arguments: { prompt: "Hello?" },
  });
  assert.equal(failed.isError, true);

  assert.equal(calls.length, 2);
  assert.equal(calls[0].tool, "elephant-list-buckets");
  assert.equal(calls[0].outcome, "ok");
  assert.equal(calls[1].tool, "elephant-ask");
  assert.equal(calls[1].outcome, "error");
  assert.deepEqual(calls[1].args, { prompt: "Hello?" });
  assert.equal(calls[1].principal, "grant:g1");
  assert.deepEqual(calls[1].scopes, ["elephant:read"]);
  assert.deepEqual(calls[1].grant, {
    gid: "g1",
    team: "t1",
    cid: "c1",
    sub: "u1",
  });
  assert.equal(typeof calls[1].durationMs, "number");
  await client.close();
  await server.close();
});

test("an escape-heavy input stays inside Slack's 2,000-character field limit and the fallback text is escaped", () => {
  const message = buildUsageMessage(
    { ...CALL, args: { prompt: "&".repeat(500) } },
    SERVER,
  );
  const question = fieldsOf(message).Question;
  assert.ok(`*Question*\n${question}`.length <= 2000);
  assert.ok(question.endsWith("…"));
  assert.doesNotMatch(question, /&[a-z]*…$/);
  assert.equal(message.text.includes("<"), false);
  assert.ok(message.text.startsWith("Elephant used · elephant-ask · &amp;"));
});
