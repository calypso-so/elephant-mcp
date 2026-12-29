// A local stand-in for a host and for the Calypso API, to see the plan card
// work without ChatGPT and without a real plan.
//
//   npm run build && npm run card:dev     then open http://localhost:8768
//
// It serves a page that plays the host's part (card/dev/host.html) and the
// real MCP server built from dist/, with the card on. Only what is outside
// this repository is made up: the Calypso API's answers about the plan and
// the buckets. Nothing leaves this machine, and nothing here is part of the
// published server.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PlanCardRollout } from "../dist/card/PlanCardRollout.js";
import { createElephantMcpServer } from "../dist/ElephantMcpServer.js";
import { RateLimiter } from "../dist/http/RateLimiter.js";
import { StatelessMcpEndpoint } from "../dist/http/StatelessMcpEndpoint.js";
import { ToolFindings } from "../dist/notices/ToolFindings.js";
import { ToolPresetRegistry } from "../dist/presets/ToolPresetRegistry.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 8768);
const DAY_MS = 86_400_000;
const MB = 1024 * 1024;
const BILLING = "https://elephant.calypso.so/project/billing";

/**
 * How the made-up API says the plan stands: "healthy", "low", the three
 * limits on the Free plan ("month", "day", "storage"), "paidMonth" (Starter
 * at its month, where a pack may be added) or "upgraded" (the same person
 * after they chose Starter).
 */
let plan = "healthy";
/** Whether the made-up API can list the buckets: a failed read costs the rows only. */
let buckets = "two";

// As the API sends them today: it holds no price for these plans.
const PLANS = [
  ["starter", "Starter", 1000, 100 * MB],
  ["pro", "Pro", 5000, 1024 * MB],
  ["ultra", "Scale", 25000, 10 * 1024 * MB],
].map(([plan_id, name, answers, storage_bytes]) => ({
  plan_id,
  name,
  answers,
  storage_bytes,
  price_usd: null,
}));

const FREE = { plan_id: "free", plan: "Free", allowed: 100, bytes: 50 * MB };
const STARTER = {
  plan_id: "starter",
  plan: "Starter",
  allowed: 1000,
  bytes: 100 * MB,
};
const STANDS = {
  healthy: { ...FREE, used: 62, today: 5, per_day: 5, fits: "starter" },
  low: { ...FREE, used: 84, today: 9, per_day: 7, fits: "starter" },
  month: {
    ...FREE,
    used: 100,
    per_day: 10,
    fits: "starter",
    limit: "month",
  },
  day: {
    ...FREE,
    used: 30,
    today: 20,
    per_day: 3,
    fits: "free",
    limit: "day",
  },
  storage: {
    ...FREE,
    used: 40,
    today: 2,
    per_day: 3,
    fits: "starter",
    limit: "storage",
    stored: 50 * MB,
  },
  paidMonth: {
    ...STARTER,
    used: 1000,
    per_day: 83,
    fits: "pro",
    limit: "month",
  },
  upgraded: { ...STARTER, used: 100, today: 4, per_day: 10, fits: "starter" },
};

/** The made-up API's usage answer for the plan as it stands. */
function usage() {
  const stands = STANDS[plan];
  const now = Date.now();
  const at = (ms) => new Date(ms).toISOString();
  // Always twelve days into its month, whatever today is: a made-up month
  // can show a pace and the day the answers run out on any day of a real one.
  const started = now - 12 * DAY_MS;
  const renews = now + 18 * DAY_MS;
  const left = Math.max(0, stands.allowed - stands.used);
  const runsOut = now + (left / stands.per_day) * DAY_MS;
  const paid = stands.plan_id !== "free";
  return {
    plan_id: stands.plan_id,
    plan: stands.plan,
    used: stands.used,
    allowed: stands.allowed,
    left,
    // The day is not read once the month has stopped the answer.
    used_today: stands.limit === "month" ? null : stands.today,
    allowed_today: stands.limit === "month" ? null : stands.allowed / 5,
    used_bytes: stands.stored ?? 12 * MB,
    allowed_bytes: stands.bytes,
    period_started_at: at(started),
    renews_at: at(renews),
    limit_reached: stands.limit ?? null,
    resumes_at:
      stands.limit === "month"
        ? at(renews)
        : stands.limit === "day"
          ? at((Math.floor(now / DAY_MS) + 1) * DAY_MS)
          : null,
    per_day: stands.per_day,
    per_month: stands.per_day * 30,
    runs_out_at: left > 0 && runsOut < renews ? at(runsOut) : null,
    fits: stands.fits,
    plans: PLANS,
    // What the API answers for the pack today (AIcore's own `ANSWER_PACK`).
    pack: paid ? { answers: 1000, price_usd: 10 } : null,
    upgrade_url: BILLING,
  };
}

const BUCKETS = [
  ["Product docs", 14],
  ["Policies", 6],
  ["Research", 9],
  ["Contracts", 4],
  ["Meeting notes", 21],
  ["Manuals", 3],
  ["Invoices", 12],
].map(([name, memberCount], at) => ({
  id: `bucket-${at}`,
  slug: name.toLowerCase().replaceAll(" ", "-"),
  name,
  status: "active",
  memberCount,
}));

// The server's outside calls, answered here.
const realFetch = globalThis.fetch;
globalThis.fetch = async (url, init) => {
  const { pathname } = new URL(String(url));
  if (pathname.endsWith("/knowledge/usage")) return Response.json(usage());
  if (pathname.endsWith("/knowledge/buckets")) {
    if (buckets === "failing") {
      return Response.json(
        { error: { code: "internal_error", message: "Made-up failure." } },
        { status: 500 },
      );
    }
    const count = { none: 0, two: 2, many: BUCKETS.length }[buckets];
    return Response.json({
      team_id: "dev-team",
      buckets: BUCKETS.slice(0, count),
    });
  }
  return realFetch(url, init);
};

const preset = ToolPresetRegistry.elephant;
const rollout = PlanCardRollout.fromEnv({ ELEPHANT_PLAN_CARDS: "on" });
const SCOPES = ["elephant:read"];

/**
 * The real endpoint, as production serves it, for one made-up caller: the
 * transport and budget of the hosted server, and this repository's server
 * behind them.
 */
class DevEndpoint extends StatelessMcpEndpoint {
  async serverFor() {
    return createElephantMcpServer({
      preset,
      api: {
        apiKey: "sk-dev-0123456789abcdef",
        apiBaseUrl: "https://api.dev.invalid/v1",
      },
      agents: {
        models: [{ id: "elephant-agent" }],
        defaultModel: "elephant-agent",
        fetchedAt: null,
        source: "api",
      },
      packageInfo: { name: "elephant-dev", version: "dev" },
      principal: "grant:dev",
      scopes: SCOPES,
      planCards: rollout,
      // What the operator channel would be told, on this terminal. A look
      // of the card that found nothing new is not told, here either.
      notices: {
        toolCalled: (call) => {
          const found = ToolFindings.of(call.args);
          console.log("notice", call.tool, call.outcome, found?.kind ?? "");
        },
      },
    });
  }
}

const endpoint = new DevEndpoint({
  preset,
  // Everyone who reaches this machine's port is the one made-up caller.
  authenticator: {
    authenticate: async () => ({
      apiKey: "sk-dev-0123456789abcdef",
      principal: "grant:dev",
      scopes: SCOPES,
    }),
  },
  limiter: new RateLimiter(100_000),
});

async function readJson(req) {
  let raw = "";
  for await (const chunk of req) raw += chunk;
  return raw ? JSON.parse(raw) : {};
}

createServer(async (req, res) => {
  try {
    const { pathname, searchParams } = new URL(
      req.url ?? "/",
      "http://localhost",
    );
    if (req.method === "GET" && pathname === "/") {
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(readFileSync(path.join(here, "..", "card", "dev", "host.html")));
      return;
    }
    if (req.method === "POST" && pathname === "/mcp") {
      await endpoint.handle(req, res, await readJson(req));
      return;
    }
    if (req.method === "POST" && pathname === "/dev/plan") {
      const is = searchParams.get("is");
      plan = is in STANDS ? is : "healthy";
    } else if (req.method === "POST" && pathname === "/dev/buckets") {
      const are = searchParams.get("are");
      buckets = ["none", "many", "failing"].includes(are) ? are : "two";
    } else {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "Content-Type": "application/json" });
    res.end(JSON.stringify({ plan, buckets }));
  } catch (error) {
    console.error(error);
    if (!res.headersSent) res.writeHead(500);
    res.end();
  }
}).listen(PORT, () => {
  console.log(`Plan card stand-in host on http://localhost:${PORT}`);
});
