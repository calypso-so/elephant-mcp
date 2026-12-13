import assert from "node:assert/strict";
import { test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { z } from "zod";

import {
  McpServer,
  McpTool,
  ToolGroup,
  ToolLogger,
  ToolRegistrar,
} from "../dist/kit.js";
import { ListedSchema } from "../dist/tools/ListedSchema.js";

// A client decides what to send a tool from the tool's listing, and a model
// reads it on every turn. The listing is written by the kit, so it stays as
// it has been since the first release whatever the MCP library or zod do with
// theirs.

const DRAFT_07 = "http://json-schema.org/draft-07/schema#";

const destination = {
  bucket: z.string().optional().describe("One bucket."),
};

/** Every kind of input the Calypso servers declare. */
const shape = {
  question: z.string().trim().min(1).max(4000).describe("What to ask."),
  depth: z.enum(["fast", "deep"]).optional().describe("How far to look."),
  limit: z.number().int().min(1).max(50).optional().describe("How many."),
  page: z.number().int().optional(),
  ratio: z.number().min(0).optional(),
  tags: z.array(z.string().trim().min(1)).max(5).optional(),
  flag: z.boolean().optional(),
  site: z.string().trim().url().describe("A public address."),
  since: z.string().datetime().optional().describe("From when."),
  time: z
    .string()
    .regex(/^\d{2}:\d{2}$/)
    .describe("Wall-clock time."),
  note: z.string().nullable().optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
  file: z
    .object({ file_id: z.string(), file_name: z.string().optional() })
    .optional(),
  items: z.array(z.object({ title: z.string(), ...destination })).optional(),
  ...destination,
};

function listing(inputShape, io = "input") {
  return ListedSchema.of(inputShape)["~standard"].jsonSchema[io]({
    target: "draft-2020-12",
  });
}

test("inputs are listed as JSON Schema draft-07, closed to what they do not name", () => {
  assert.deepEqual(listing(shape), {
    $schema: DRAFT_07,
    type: "object",
    properties: {
      question: {
        type: "string",
        minLength: 1,
        maxLength: 4000,
        description: "What to ask.",
      },
      depth: {
        type: "string",
        enum: ["fast", "deep"],
        description: "How far to look.",
      },
      limit: {
        type: "integer",
        minimum: 1,
        maximum: 50,
        description: "How many.",
      },
      // A whole number with no limits of its own states none.
      page: { type: "integer" },
      ratio: { type: "number", minimum: 0 },
      tags: {
        type: "array",
        maxItems: 5,
        items: { type: "string", minLength: 1 },
      },
      flag: { type: "boolean" },
      site: { type: "string", format: "uri", description: "A public address." },
      // A format is not said a second time as a pattern.
      since: {
        type: "string",
        format: "date-time",
        description: "From when.",
      },
      // A pattern the tool wrote itself is kept.
      time: {
        type: "string",
        pattern: "^\\d{2}:\\d{2}$",
        description: "Wall-clock time.",
      },
      note: { type: ["string", "null"] },
      // Free-form: any keys, any values.
      metadata: { type: "object", additionalProperties: {} },
      file: {
        type: "object",
        properties: {
          file_id: { type: "string" },
          file_name: { type: "string" },
        },
        required: ["file_id"],
        additionalProperties: false,
      },
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            title: { type: "string" },
            bucket: { type: "string", description: "One bucket." },
          },
          required: ["title"],
          additionalProperties: false,
        },
      },
      // An input used in two places is written out in both.
      bucket: { type: "string", description: "One bucket." },
    },
    required: ["question", "site", "time"],
    additionalProperties: false,
  });
});

test("a tool with no inputs lists an empty object that forbids nothing", () => {
  // As the 1.x library listed it. A host that checks a call against the
  // listing must keep letting through an argument a model made up.
  assert.deepEqual(listing({}), {
    $schema: DRAFT_07,
    type: "object",
    properties: {},
  });
  // What such a tool gives back is still said in full.
  assert.equal(listing({}, "output").additionalProperties, false);
});

test("an input named like a schema keyword is an input, and data is left as written", () => {
  const listed = listing({
    format: z.string().regex(/^[a-z]+$/),
    propertyNames: z.string(),
    minimum: z.number().int(),
    kind: z.enum(["object"]).default("object"),
  });
  assert.deepEqual(listed.properties, {
    format: { type: "string", pattern: "^[a-z]+$" },
    propertyNames: { type: "string" },
    minimum: { type: "integer" },
    kind: { type: "string", enum: ["object"], default: "object" },
  });
});

test("what a tool gives back is listed with what it always holds", () => {
  const output = {
    slug: z.string(),
    count: z.number().int().default(0),
  };
  assert.deepEqual(listing(output, "output").required, ["slug", "count"]);
  assert.deepEqual(listing(output, "input").required, ["slug"]);
});

test("one shape is written once, however many requests register its tool", () => {
  assert.equal(ListedSchema.of(shape), ListedSchema.of(shape));
  assert.equal(listing(shape), listing(shape));
});

const look = ToolGroup.define({
  id: "look",
  scope: "toy:read",
  can: "look things up",
  cannot: "",
});

class AskTool extends McpTool {
  name = "toy-ask";
  title = "Ask";
  description = "Asks.";
  inputSchema = shape;
  group = look;
  annotations = {
    readOnlyHint: true,
    destructiveHint: false,
    openWorldHint: false,
  };
  failure = "Could not ask.";

  async run(args) {
    return { json: args };
  }
}

async function connected() {
  const server = new McpServer({ name: "toy", version: "0" });
  ToolRegistrar.register(server, new AskTool(), {
    log: new ToolLogger(server, "key:test"),
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "listing-test", version: "0" });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return client;
}

const good = {
  question: "  what is it?  ",
  site: " https://example.com/a ",
  time: "09:30",
};

test("a client is shown the kit's listing, and a call is checked against the same inputs", async () => {
  const client = await connected();
  const [tool] = (await client.listTools()).tools;
  assert.deepEqual(tool.inputSchema, listing(shape));

  const result = await client.callTool({
    name: "toy-ask",
    arguments: { ...good, notAnInput: true },
  });
  // Trimmed, and what the tool did not ask for never reaches it.
  assert.deepEqual(JSON.parse(result.content[0].text), {
    question: "what is it?",
    site: "https://example.com/a",
    time: "09:30",
  });
  await client.close();
});

test("an input a tool cannot take comes back as an error the model can read", async () => {
  const client = await connected();
  const refused = async (args) => {
    const result = await client.callTool({ name: "toy-ask", arguments: args });
    assert.equal(result.isError, true);
    return result.content[0].text;
  };
  assert.match(
    await refused({ site: good.site, time: good.time }),
    /Invalid arguments for tool toy-ask: question: /,
  );
  assert.match(await refused({ ...good, limit: "ten" }), /limit: /);
  assert.match(await refused({ ...good, limit: 51 }), /limit: /);
  assert.match(await refused({ ...good, time: "half past nine" }), /time: /);
  assert.match(await refused({ ...good, site: "not an address" }), /site: /);
  assert.match(await refused({ ...good, since: "yesterday" }), /since: /);
  assert.match(await refused({ ...good, depth: "deepest" }), /depth: /);
  await client.close();
});
