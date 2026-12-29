import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { PlanCardRollout } from "../dist/card/PlanCardRollout.js";
import { createElephantMcpServer } from "../dist/ElephantMcpServer.js";
import { isNews, planSaid } from "../dist/notices/PlanOutcome.js";
import { summarizePlanCalls } from "../dist/notices/PlanUsageSummary.js";
import { SlackUsageNotices } from "../dist/notices/SlackUsageNotices.js";
import { ToolFindings } from "../dist/notices/ToolFindings.js";
import { buildUsageMessage } from "../dist/notices/UsageMessage.js";
import { ToolPresetRegistry } from "../dist/presets/ToolPresetRegistry.js";

// What the operator channel hears of the plan card: which view an answer
// carried, each button pressed on it, and a limit that lifted, once. Never
// the kept question's words, a file name or a bucket name.

const MB = 1024 * 1024;
const BILLING = "https://elephant.calypso.so/project/billing";
const QUESTION = "What does the Northwind contract say about refunds?";

const usage = (extra = {}) => ({
  plan_id: "free",
  plan: "Free",
  used: 62,
  allowed: 100,
  left: 38,
  used_today: 5,
  allowed_today: 20,
  used_bytes: 12 * MB,
  allowed_bytes: 50 * MB,
  period_started_at: "2026-12-01T00:00:00+00:00",
  renews_at: "2027-01-01T00:00:00+00:00",
  limit_reached: null,
  resumes_at: null,
  per_day: 5,
  per_month: 150,
  runs_out_at: null,
  fits: "starter",
  plans: [
    {
      plan_id: "starter",
      name: "Starter",
      answers: 1000,
      storage_bytes: 100 * MB,
      price_usd: null,
    },
    {
      plan_id: "pro",
      name: "Pro",
      answers: 5000,
      storage_bytes: 1024 * MB,
      price_usd: null,
    },
  ],
  pack: null,
  upgrade_url: BILLING,
  ...extra,
});
const LOW = usage({ used: 84, left: 16 });
const MONTH = usage({
  used: 100,
  left: 0,
  limit_reached: "month",
  resumes_at: "2027-01-01T00:00:00+00:00",
  per_day: 10,
  per_month: 300,
});
const FULL = usage({ used_bytes: 50 * MB, limit_reached: "storage" });
const ON_STARTER = usage({
  plan_id: "starter",
  plan: "Starter",
  allowed: 1000,
});

// --- the words -----------------------------------------------------------------

test("each thing the plan card can tell the channel is said in a few fixed words", () => {
  const shown = {
    kind: "plan_shown",
    used: 62,
    allowed: 100,
    plan: "Free",
    questionKept: false,
  };
  assert.equal(
    planSaid({ ...shown, view: "good" }),
    "All good · Free · 62 of 100 answers",
  );
  assert.equal(
    planSaid({ ...shown, view: "low", used: 84 }),
    "⚠️ Running low · Free · 84 of 100 answers · 16 left",
  );
  assert.equal(
    planSaid({
      ...shown,
      view: "hold",
      limit: "month",
      used: 100,
      questionKept: true,
    }),
    "⚠️ On hold · this month's answers used · Free · 100 of 100 answers · question kept",
  );
  assert.equal(
    planSaid({ ...shown, view: "hold", limit: "day", used: 30 }),
    "⚠️ On hold · today's answers used · Free · 30 of 100 answers",
  );
  assert.equal(
    planSaid({ ...shown, view: "hold", limit: "storage" }),
    "⚠️ On hold · storage full · Free · 62 of 100 answers",
  );
  assert.equal(
    planSaid({
      ...shown,
      view: "fit",
      used: 1000,
      allowed: 1000,
      perMonth: 2500,
      fits: "Pro",
    }),
    "Which plan fits · Free · 1,000 of 1,000 answers · about 2,500 a month · fits Pro",
  );
  assert.equal(
    planSaid({ ...shown, view: "fit", plan: undefined }),
    "Which plan fits · 62 of 100 answers",
  );

  const said = (press, was) =>
    planSaid({
      kind: "plan_pressed",
      press,
      was,
      plan: "Free",
      offered: "Starter",
    });
  assert.equal(
    said("continue", "hold"),
    '👆 Pressed "Continue in Elephant" · from the on hold view · on Free · Starter put forward',
  );
  assert.match(
    said("choose", "fit"),
    /^👆 Pressed "Choose a plan" · from the plan fit view/,
  );
  assert.match(said("compare", "hold"), /^👆 Pressed "Compare all plans"/);
  assert.match(
    said("which_plan", "standing"),
    /^👆 Pressed "Which plan fits me\?" · from the standing view/,
  );
  assert.match(
    said("ask_now", "again"),
    /^👆 Pressed "Ask it now" · from the on again view/,
  );
  assert.match(
    said("open_knowledge", undefined),
    /^👆 Pressed "Open your knowledge" · on Free/,
  );

  assert.equal(
    planSaid({
      kind: "plan_watched",
      held: false,
      was: "hold",
      plan: "Starter",
    }),
    "✅ On again · now on Starter · seen by the card",
  );
  assert.equal(
    planSaid({ kind: "plan_watched", held: true, was: "hold" }),
    "Card read · on hold",
  );
  assert.equal(
    planSaid({ kind: "plan_watched", held: false }),
    "Card read · clear",
  );
});

test("the card's own look is news only when a limit on screen lifted; everything else always is", () => {
  const look = (held, was) => isNews({ kind: "plan_watched", held, was });
  assert.equal(look(true, "hold"), false);
  assert.equal(look(false, "hold"), true);
  // A card opened again later finds no limit with none on screen: no news.
  assert.equal(look(false, undefined), false);
  assert.equal(look(false, "again"), false);
  assert.equal(isNews({ kind: "plan_pressed", press: "compare" }), true);
  assert.equal(
    isNews({
      kind: "plan_shown",
      view: "good",
      used: 1,
      allowed: 2,
      questionKept: false,
    }),
    true,
  );
  // A call that recorded nothing is posted as it always was.
  assert.equal(isNews(null), true);
});

test("what a tool found travels beside the caller's inputs, and never breaks a call", () => {
  const found = new ToolFindings();
  const args = { about: "plan" };
  assert.equal(found.attach(args), args);
  assert.equal(ToolFindings.of(args), null);
  const outcome = { kind: "plan_watched", held: true };
  found.record(args, outcome);
  const attached = found.attach(args);
  assert.notEqual(attached, args);
  assert.deepEqual(Object.keys(attached), ["about"]);
  assert.equal(ToolFindings.of(attached), outcome);
  // It is not among the inputs a post lists, and does not survive as JSON.
  assert.equal(JSON.stringify(attached), '{"about":"plan"}');
  for (const odd of [undefined, null, "text", 7]) {
    found.record(odd, outcome);
    assert.equal(found.attach(odd), odd);
    assert.equal(ToolFindings.of(odd), null);
  }
});

// --- the posts -----------------------------------------------------------------

const realFetch = globalThis.fetch;
let answers;
let posts;
beforeEach(() => {
  answers = { usage: usage() };
  posts = [];
  globalThis.fetch = async (url) => {
    const { pathname } = new URL(String(url));
    if (pathname.endsWith("/knowledge/usage")) {
      return answers.usage instanceof Response
        ? answers.usage.clone()
        : Response.json(answers.usage);
    }
    if (pathname.endsWith("/knowledge/buckets")) {
      return Response.json({
        team_id: "team-1",
        buckets: [
          {
            id: "b1",
            name: "Northwind contracts",
            status: "active",
            memberCount: 3,
          },
        ],
      });
    }
    return Response.json({ error: { code: "not_found" } }, { status: 404 });
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const card = () => ({
  uri: "ui://elephant/plan-test.html",
  name: "test card",
  description: "test",
  domain: "https://elephant.calypso.so",
  loads: {},
  prefersBorder: false,
  html: () => "<!doctype html><title>plan</title>",
  meta: () => ({
    ui: {
      csp: { connectDomains: [], resourceDomains: [] },
      domain: "https://elephant.calypso.so",
      prefersBorder: false,
    },
  }),
});

async function connect(env = { ELEPHANT_PLAN_CARDS: "on" }) {
  const server = createElephantMcpServer({
    preset: ToolPresetRegistry.elephant,
    api: { apiKey: "sk-test", apiBaseUrl: "https://api.example.test/v1" },
    agents: {
      models: [{ id: "elephant-agent" }],
      defaultModel: "elephant-agent",
      fetchedAt: null,
      source: "api",
    },
    packageInfo: { name: "elephant-test", version: "0.0.0-test" },
    principal: "grant:g1",
    scopes: ["elephant:read"],
    grant: { gid: "g1", team: "team-1", clientName: "ChatGPT" },
    planCards: PlanCardRollout.fromEnv(env, card),
    notices: { toolCalled: (post) => posts.push(post) },
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "plan-notice-test", version: "0" });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return client;
}
const call = (client, name, args = {}) =>
  client.callTool({ name, arguments: args });
/** The post's first field, as the channel shows it: its label and its words. */
const told = (post) => {
  const summary = summarizePlanCalls(post.tool, post.args);
  const first = summary?.fields[0];
  return first ? `${first.label}: ${first.value}` : null;
};
const posted = () => posts.map((post) => `${post.tool} | ${told(post)}`);

test("an answer is posted with the view it carried to the card", async () => {
  const client = await connect();
  await call(client, "elephant-usage");
  answers.usage = LOW;
  await call(client, "elephant-usage");
  answers.usage = MONTH;
  await call(client, "elephant-usage", { question: QUESTION });
  answers.usage = FULL;
  await call(client, "elephant-usage");
  answers.usage = MONTH;
  await call(client, "elephant-usage", { about: "plan" });
  answers.usage = usage();
  await call(client, "elephant-usage", { about: "plan" });
  assert.deepEqual(posted(), [
    "elephant-usage | Plan card: All good · Free · 62 of 100 answers",
    "elephant-usage | Plan card: ⚠️ Running low · Free · 84 of 100 answers · 16 left",
    "elephant-usage | Plan card: ⚠️ On hold · this month's answers used · Free · 100 of 100 answers · question kept",
    "elephant-usage | Plan card: ⚠️ On hold · storage full · Free · 62 of 100 answers",
    // A limit holds whatever was asked.
    "elephant-usage | Plan card: ⚠️ On hold · this month's answers used · Free · 100 of 100 answers",
    "elephant-usage | Plan card: Which plan fits · Free · 62 of 100 answers · about 150 a month · fits Starter",
  ]);
  await client.close();
});

test("a post never carries the kept question's words or a bucket's name", async () => {
  const sent = [];
  const notices = new SlackUsageNotices(
    "https://hooks.slack.test/x",
    { version: "0.0.0-test", publicBaseUrl: "https://mcp.calypso.so" },
    {
      summarize: summarizePlanCalls,
      post: async (_url, message) => sent.push(message),
    },
  );
  const client = await connect();
  answers.usage = MONTH;
  await call(client, "elephant-usage", {
    question: QUESTION,
    about: "standing",
  });
  await call(client, "elephant-usage-watch", {
    was: "hold",
    pressed: "ask_now",
  });
  for (const post of posts) await notices.send(post);
  assert.equal(sent.length, 2);
  const written = JSON.stringify(sent);
  assert.doesNotMatch(written, /Northwind|refunds/);
  assert.match(written, /Plan card/);
  assert.match(written, /question kept/);
  // Without the plan tools' own reading, the generic one would have shown it.
  const generic = JSON.stringify(
    buildUsageMessage(posts[0], {
      version: "0",
      publicBaseUrl: "https://mcp.calypso.so",
    }),
  );
  assert.match(generic, /Northwind/);
  await client.close();
});

test("a press on the card is posted, with the view it came from and the plan put forward", async () => {
  const client = await connect();
  answers.usage = MONTH;
  await call(client, "elephant-usage-watch", {
    was: "hold",
    pressed: "continue",
  });
  await call(client, "elephant-usage-watch", {
    was: "hold",
    pressed: "compare",
  });
  await call(client, "elephant-usage-watch", {
    was: "hold",
    pressed: "choose",
  });
  answers.usage = LOW;
  await call(client, "elephant-usage-watch", {
    was: "standing",
    pressed: "which_plan",
  });
  await call(client, "elephant-usage-watch", {
    was: "standing",
    pressed: "open_knowledge",
  });
  answers.usage = ON_STARTER;
  await call(client, "elephant-usage-watch", {
    was: "again",
    pressed: "ask_now",
  });
  assert.deepEqual(posted(), [
    'elephant-usage-watch | Plan card: 👆 Pressed "Continue in Elephant" · from the on hold view · on Free · Starter put forward',
    'elephant-usage-watch | Plan card: 👆 Pressed "Compare all plans" · from the on hold view · on Free · Starter put forward',
    'elephant-usage-watch | Plan card: 👆 Pressed "Choose a plan" · from the on hold view · on Free · Starter put forward',
    'elephant-usage-watch | Plan card: 👆 Pressed "Which plan fits me?" · from the standing view · on Free · Starter put forward',
    'elephant-usage-watch | Plan card: 👆 Pressed "Open your knowledge" · from the standing view · on Free · Starter put forward',
    'elephant-usage-watch | Plan card: 👆 Pressed "Ask it now" · from the on again view · on Starter · Pro put forward',
  ]);
  await client.close();
});

test("the card's quiet looks are not posted; a limit that lifts is, once", async () => {
  const client = await connect();
  answers.usage = MONTH;
  await call(client, "elephant-usage-watch", { was: "hold" });
  await call(client, "elephant-usage-watch", { was: "hold" });
  assert.deepEqual(posted(), []);
  answers.usage = ON_STARTER;
  await call(client, "elephant-usage-watch", { was: "hold" });
  // The card now shows "on again", and a card opened again later looks once
  // and says nothing of what it showed: neither is news.
  await call(client, "elephant-usage-watch", { was: "again" });
  await call(client, "elephant-usage-watch");
  assert.deepEqual(posted(), [
    "elephant-usage-watch | Plan card: ✅ On again · now on Starter · seen by the card",
  ]);
  await client.close();
});

test("a look that fails is posted, as any failed call is", async () => {
  const client = await connect();
  answers.usage = Response.json(
    { error: { code: "internal_error" } },
    { status: 500 },
  );
  const failed = await call(client, "elephant-usage-watch", { was: "hold" });
  assert.equal(failed.isError, true);
  assert.deepEqual(
    posts.map((post) => [post.tool, post.outcome, told(post)]),
    [["elephant-usage-watch", "error", null]],
  );
  await client.close();
});

test("the card can only name the buttons and views it has: anything else is refused", async () => {
  const client = await connect();
  const result = await call(client, "elephant-usage-watch", {
    pressed: "buy now <b>",
  });
  assert.equal(result.isError, true);
  const odd = await call(client, "elephant-usage-watch", { was: "paused" });
  assert.equal(odd.isError, true);
  assert.deepEqual(posted(), []);
  await client.close();
});

test("every other tool is posted exactly as it was, switched on or not", async () => {
  // The plan tools' reading leaves every other tool to the usual one.
  assert.equal(summarizePlanCalls("elephant-ask", { prompt: "x" }), null);
  assert.equal(summarizePlanCalls("elephant-list-buckets", {}), null);
  const perSwitch = [];
  for (const env of [{}, { ELEPHANT_PLAN_CARDS: "on" }]) {
    posts = [];
    const client = await connect(env);
    await call(client, "elephant-list-buckets", { includeSources: false });
    perSwitch.push(
      posts.map(({ durationMs, ...post }) => {
        assert.equal(typeof durationMs, "number");
        return post;
      }),
    );
    await client.close();
  }
  assert.equal(perSwitch[0].length, 1);
  assert.deepEqual(perSwitch[1], perSwitch[0]);
  assert.deepEqual(perSwitch[0][0].args, { includeSources: false });
  assert.deepEqual(Object.getOwnPropertySymbols(perSwitch[1][0].args), []);
});
