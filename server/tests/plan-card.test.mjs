import assert from "node:assert/strict";
import { afterEach, beforeEach, test } from "node:test";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { CardNumbers } from "../dist/card/CardNumbers.js";
import { CardTimes } from "../dist/card/CardTimes.js";
import {
  knownKnowledge,
  planCardPayload,
  planFacts,
  planSummary,
} from "../dist/card/PlanCardAnswer.js";
import { planCopy } from "../dist/card/PlanCardCopy.js";
import {
  answersLeft,
  daysObserved,
  isStale,
  meterShare,
  nextPlanFace,
  planMark,
  planToOffer,
  runningLow,
  STALE_AFTER_MS,
  shouldWatch,
  WATCH_FOR_MS,
} from "../dist/card/PlanCardFace.js";
import {
  BUCKET_ROWS,
  QUESTION_MAX,
  readPlanCardPayload,
} from "../dist/card/PlanCardPayload.js";
import { PlanCardRollout } from "../dist/card/PlanCardRollout.js";
import { CARD_MIME_TYPE } from "../dist/cards/McpCard.js";
import { createElephantMcpServer } from "../dist/ElephantMcpServer.js";
import { ToolPresetRegistry } from "../dist/presets/ToolPresetRegistry.js";
import { PlanStanding } from "../dist/tools/PlanStanding.js";
import { WITH_THE_PLAN_CARD } from "../dist/tools/UsageTool.js";
import { PLAN_LIMIT_NOTE } from "../dist/views/PlanLimitView.js";

// The plan card: how the month's answers and the storage stand, on hold at a
// limit, which plan fits, and on again. What the API answers is made up
// here; the server and the card's own rules are the real ones.

const NOW = Date.parse("2026-12-13T12:00:00Z");
const DAY = 86_400_000;
const MB = 1024 * 1024;
const BILLING = "https://elephant.calypso.so/project/billing";
/** The same page, asked to open on its plan chooser: the link handed on. */
const CHOOSER = `${BILLING}?manage=plans`;
const KNOWLEDGE = "https://elephant.calypso.so/buckets";
const STARTED = "2026-12-01T00:00:00+00:00";
const RENEWS = "2027-01-01T00:00:00+00:00";
const iso = (ms) => new Date(ms).toISOString();

// As the API sends them: it holds no price for these plans.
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

/** The API's usage answer for a Free plan, twelve days into its month. */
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
  period_started_at: STARTED,
  renews_at: RENEWS,
  limit_reached: null,
  resumes_at: null,
  per_day: 5,
  per_month: 150,
  runs_out_at: null,
  fits: "starter",
  plans: PLANS,
  pack: null,
  upgrade_url: BILLING,
  ...extra,
});
const LOW = usage({
  used: 84,
  left: 16,
  per_day: 7,
  per_month: 210,
  runs_out_at: iso(NOW + 2 * DAY),
});
const MONTH = usage({
  used: 100,
  left: 0,
  used_today: null,
  allowed_today: null,
  limit_reached: "month",
  resumes_at: RENEWS,
  per_day: 10,
  per_month: 300,
});
const TODAY = usage({
  used: 30,
  used_today: 20,
  limit_reached: "day",
  resumes_at: "2026-12-14T00:00:00+00:00",
  per_day: 3,
  per_month: 90,
  fits: "free",
});
const FULL = usage({ used_bytes: 50 * MB, limit_reached: "storage" });
// The pack as the API answers it today, on a paid plan alone.
const PACK = { answers: 1000, price_usd: 10 };
const ON_STARTER = usage({
  plan_id: "starter",
  plan: "Starter",
  used: 100,
  allowed: 1000,
  left: 900,
  allowed_today: 200,
  allowed_bytes: 100 * MB,
  per_day: 10,
  per_month: 300,
  pack: PACK,
});

const ASK = {
  topic: "standing",
  link: CHOOSER,
  knowledgeLink: KNOWLEDGE,
  knowledge: null,
};
const payloadOf = (answer, ask = {}) =>
  planCardPayload(answer, { ...ASK, ...ask }, NOW);

const BUCKET_LIST = {
  team_id: "team-1",
  buckets: [
    { id: "b1", name: "Product docs", status: "active", memberCount: 14 },
    { id: "b2", name: "Policies", status: "active", filesCount: 6 },
    { id: "b3", name: "Old", status: "archived", memberCount: 40 },
  ],
};

// --- the payload ---------------------------------------------------------------

test("the card is handed the standing as the API gave it, and reads it back", () => {
  const payload = payloadOf(LOW, {
    question: "What does the refund policy say?",
    knowledge: { buckets: 2, sources: 20, rows: [] },
  });
  assert.deepEqual(payload, {
    v: 1,
    serverNowMs: NOW,
    link: CHOOSER,
    knowledgeLink: KNOWLEDGE,
    topic: "standing",
    limit: null,
    resumesAtMs: null,
    planId: "free",
    plan: "Free",
    used: 84,
    allowed: 100,
    allowedToday: 20,
    storageUsedBytes: 12 * MB,
    storageAllowedBytes: 50 * MB,
    periodStartedAtMs: Date.parse(STARTED),
    renewsAtMs: Date.parse(RENEWS),
    perDay: 7,
    perMonth: 210,
    runsOutAtMs: NOW + 2 * DAY,
    fits: "starter",
    plans: [
      {
        id: "starter",
        name: "Starter",
        answers: 1000,
        storageBytes: 100 * MB,
        priceUsd: null,
      },
      {
        id: "pro",
        name: "Pro",
        answers: 5000,
        storageBytes: 1024 * MB,
        priceUsd: null,
      },
      {
        id: "ultra",
        name: "Scale",
        answers: 25000,
        storageBytes: 10 * 1024 * MB,
        priceUsd: null,
      },
    ],
    pack: null,
    question: "What does the refund policy say?",
    knowledge: { buckets: 2, sources: 20, rows: [] },
  });
  assert.deepEqual(readPlanCardPayload({ _meta: { plan: payload } }), payload);
});

test("a limit travels with the moment it lifts; storage has none", () => {
  const month = payloadOf(MONTH);
  assert.deepEqual(
    [month.limit, month.resumesAtMs, month.allowedToday],
    ["month", Date.parse(RENEWS), null],
  );
  const day = payloadOf(TODAY);
  assert.deepEqual(
    [day.limit, day.resumesAtMs],
    ["day", Date.parse("2026-12-14T00:00:00Z")],
  );
  const full = payloadOf(FULL);
  assert.deepEqual([full.limit, full.resumesAtMs], ["storage", null]);
  // A limit this card does not know is no limit to draw.
  assert.equal(payloadOf(usage({ limit_reached: "seats" })).limit, null);
});

test("a price reaches the card only when the API sent one", () => {
  assert.deepEqual(
    payloadOf(usage()).plans.map((plan) => plan.priceUsd),
    [null, null, null],
  );
  // A made-up price: the API sends none for these plans today.
  const priced = usage({
    plans: [{ ...PLANS[0], price_usd: 7.5 }, ...PLANS.slice(1)],
  });
  assert.deepEqual(
    payloadOf(priced).plans.map((plan) => plan.priceUsd),
    [7.5, null, null],
  );
  assert.equal(payloadOf(usage()).pack, null);
  assert.deepEqual(payloadOf(ON_STARTER).pack, {
    answers: 1000,
    priceUsd: 10,
  });
});

test("an answer with no month to draw brings no card", () => {
  assert.equal(payloadOf({}), undefined);
  assert.equal(payloadOf(usage({ renews_at: null })), undefined);
  assert.equal(payloadOf(usage({ period_started_at: "soon" })), undefined);
  assert.equal(payloadOf(usage({ allowed: 0 })), undefined);
});

test("a result the card cannot trust is not read", () => {
  const payload = payloadOf(usage());
  const read = (changed) =>
    readPlanCardPayload({ _meta: { plan: { ...payload, ...changed } } });
  assert.notEqual(read({}), null);
  assert.equal(readPlanCardPayload({}), null);
  assert.equal(readPlanCardPayload({ _meta: {} }), null);
  for (const changed of [
    { v: 2 },
    { link: "http://elephant.calypso.so/project/billing" },
    { knowledgeLink: "javascript:alert(1)" },
    { topic: "prices" },
    { limit: "seats" },
    { used: -1 },
    { storageAllowedBytes: "50 MB" },
    { question: 7 },
    { plans: [{ id: "starter" }] },
    { renewsAtMs: 0 },
  ]) {
    assert.equal(read(changed), null, JSON.stringify(changed));
  }
  // Rows that are not rows cost the rows, never the card.
  assert.equal(read({ knowledge: { buckets: 1 } }).knowledge, null);
});

test("the kept question is handed over as one line, and not too long", () => {
  const kept = (question) => payloadOf(MONTH, { question }).question;
  assert.equal(
    kept("  What does\n the policy   say? "),
    "What does the policy say?",
  );
  assert.equal(kept("   "), null);
  assert.equal(kept(undefined), null);
  const long = kept("why ".repeat(400));
  assert.equal(long.length, QUESTION_MAX);
  assert.ok(long.endsWith("…"));
});

test("the knowledge is the buckets in use: the totals, and the first few by name", () => {
  assert.deepEqual(knownKnowledge(asList(BUCKET_LIST)), {
    buckets: 2,
    sources: 20,
    rows: [
      { name: "Product docs", sources: 14 },
      { name: "Policies", sources: 6 },
    ],
  });
  const many = knownKnowledge(
    asList({
      buckets: Array.from({ length: 8 }, (_, at) => ({
        id: `b${at}`,
        slug: `slug-${at}`,
        fileIds: ["f1", "f2"],
        knowledgeIds: ["f2", "w1"],
      })),
    }),
  );
  assert.equal(many.buckets, 8);
  assert.equal(many.rows.length, BUCKET_ROWS);
  // A bucket with no name is called by its slug; its sources are counted once.
  assert.deepEqual(many.rows[0], { name: "slug-0", sources: 3 });
  assert.equal(many.sources, 24);
  assert.deepEqual(knownKnowledge(asList({ buckets: [] })), {
    buckets: 0,
    sources: 0,
    rows: [],
  });
});

/** A bucket listing as the API client hands it on. */
function asList(body) {
  return {
    team_id: "team-1",
    buckets: body.buckets.map((bucket) => ({
      knowledgeIds: [],
      fileIds: [],
      fileKnowledgeIds: [],
      counts: {},
      ...bucket,
    })),
  };
}

// --- the rules -----------------------------------------------------------------

test("the meter says so once few answers are left, and not when none are", () => {
  assert.equal(meterShare({ used: 62, allowed: 100 }), 0.62);
  assert.equal(meterShare({ used: 130, allowed: 100 }), 1);
  assert.equal(meterShare({ used: 5, allowed: 0 }), 0);
  assert.equal(answersLeft({ used: 84, allowed: 100 }), 16);
  assert.equal(answersLeft({ used: 130, allowed: 100 }), 0);
  assert.equal(runningLow({ used: 79, allowed: 100 }), false);
  assert.equal(runningLow({ used: 80, allowed: 100 }), true);
  assert.equal(runningLow({ used: 99, allowed: 100 }), true);
  assert.equal(runningLow({ used: 100, allowed: 100 }), false);
});

test("each plan is marked against the person's own pace and what they have saved", () => {
  const free = payloadOf(usage({ per_month: 1200, fits: "pro" }));
  assert.deepEqual(
    free.plans.map((plan) => planMark(plan, free)),
    ["small", "fits", "none"],
  );
  const starter = payloadOf(ON_STARTER);
  assert.deepEqual(
    starter.plans.map((plan) => planMark(plan, starter)),
    ["yours", "none", "none"],
  );
  // Too small is said of a pace that is known, never guessed.
  const unknown = payloadOf(
    usage({ per_day: null, per_month: null, fits: null }),
  );
  assert.deepEqual(
    unknown.plans.map((plan) => planMark(plan, unknown)),
    ["none", "none", "none"],
  );
  // And of storage: a plan that cannot hold what is saved is too small.
  const heavy = payloadOf(usage({ used_bytes: 600 * MB, fits: "pro" }));
  assert.equal(planMark(heavy.plans[0], heavy), "small");
});

test("the plan put forward is the one that fits when it is a step up, else the next one up", () => {
  const offered = (answer) => planToOffer(payloadOf(answer))?.id ?? null;
  assert.equal(offered(usage({ fits: "pro" })), "pro");
  // The pace fits the plan they have: the next one up is what lifts a limit.
  assert.equal(offered(TODAY), "starter");
  assert.equal(offered(usage({ fits: null })), "starter");
  assert.equal(offered(ON_STARTER), "pro");
  // A plan below their own is never put forward.
  assert.equal(
    offered(usage({ plan_id: "pro", plan: "Pro", fits: "starter" })),
    "ultra",
  );
  assert.equal(offered(usage({ plan_id: "ultra", plan: "Scale" })), null);
});

test("a limit that was on screen and is gone is said once, on a face of its own", () => {
  const clear = payloadOf(usage());
  const fit = payloadOf(usage(), { topic: "plan" });
  const held = payloadOf(MONTH);
  assert.equal(nextPlanFace(null, clear), "standing");
  assert.equal(nextPlanFace(null, fit), "fit");
  assert.equal(nextPlanFace(null, held), "hold");
  // A limit holds whatever was asked.
  assert.equal(nextPlanFace(null, payloadOf(MONTH, { topic: "plan" })), "hold");
  assert.equal(nextPlanFace("standing", held), "hold");
  assert.equal(nextPlanFace("hold", clear), "again");
  assert.equal(nextPlanFace("again", clear), "again");
  assert.equal(nextPlanFace("fit", clear), "standing");
});

test("the card looks again only while on hold, and only for a while after the person left for Elephant", () => {
  assert.equal(shouldWatch("hold", null, NOW), false);
  assert.equal(shouldWatch("hold", NOW - 60_000, NOW), true);
  assert.equal(shouldWatch("hold", NOW - WATCH_FOR_MS, NOW), false);
  for (const face of ["standing", "fit", "again", null]) {
    assert.equal(shouldWatch(face, NOW - 60_000, NOW), false);
  }
  // A kept result is looked at again once, when it is old and was on hold.
  const held = payloadOf(MONTH);
  assert.equal(isStale(held, NOW + STALE_AFTER_MS), false);
  assert.equal(isStale(held, NOW + STALE_AFTER_MS + 1), true);
  assert.equal(isStale(payloadOf(usage()), NOW + DAY), false);
});

test("the pace is taken from the whole days of the month so far, at least one", () => {
  assert.equal(daysObserved(payloadOf(usage())), 12);
  const firstHour = planCardPayload(
    usage(),
    ASK,
    Date.parse(STARTED) + 3_600_000,
  );
  assert.equal(daysObserved(firstHour), 1);
});

// --- numbers, sizes and words ----------------------------------------------------

test("numbers, prices and sizes are written for the viewer's language", () => {
  const en = new CardNumbers("en-US");
  const es = new CardNumbers("es_ES");
  const pt = new CardNumbers("pt-BR");
  assert.equal(en.count(25000), "25,000");
  assert.equal(es.count(1000), "1.000");
  assert.equal(pt.count(25000), "25.000");
  assert.equal(en.usd(10), "$10");
  assert.equal(en.usd(7.5), "$7.50");
  assert.equal(en.size(12 * MB), "12 MB");
  assert.equal(en.size(1024 * MB), "1 GB");
  assert.equal(en.size(1536 * MB), "1.5 GB");
  assert.equal(es.size(1536 * MB), "1,5 GB");
  // Something saved is never said as nothing.
  assert.equal(en.size(200 * 1024), "1 MB");
  assert.equal(en.size(0), "0 MB");
  const of = (used, allowed) => `${used} of ${allowed}`;
  assert.equal(en.sizeOf(12 * MB, 50 * MB, of), "12 of 50 MB");
  assert.equal(en.sizeOf(12 * MB, 1024 * MB, of), "12 MB of 1 GB");
  assert.equal(en.sizeOf(2560 * MB, 10 * 1024 * MB, of), "2.5 of 10 GB");
  assert.equal(new CardNumbers("not a locale").count(1500), "1,500");
});

test("the day answers run out is a weekday within the week, a date after it", () => {
  const times = new CardTimes("en-US", "UTC");
  assert.equal(times.weekday(NOW + 4 * DAY, NOW), "Thursday");
  assert.equal(times.weekday(NOW + 8 * DAY, NOW), null);
  assert.equal(times.date(Date.parse(RENEWS), NOW), "Jan 1");
  assert.equal(
    new CardTimes("es-MX", "UTC").date(Date.parse(RENEWS), NOW),
    "1 ene",
  );
});

test("the words of the five views, as the mockups have them", () => {
  const copy = planCopy("en-US");
  assert.equal(copy.product, "Elephant");
  assert.equal(copy.goodWord, "All good");
  assert.equal(copy.knowledgeTitle, "Your knowledge");
  assert.equal(copy.knowledge(2, 20, "2", "20"), "2 buckets, 20 sources.");
  assert.equal(copy.knowledge(1, 1, "1", "1"), "1 bucket, 1 source.");
  assert.equal(copy.answersLabel, "Answers this month");
  assert.equal(copy.usedOf("62", "100"), "62 of 100");
  assert.equal(copy.storageLabel, "Storage");
  assert.equal(copy.sources(14, "14"), "14 sources");
  assert.equal(copy.openKnowledge, "Open your knowledge in Elephant");

  assert.equal(copy.lowWord, "Running low");
  assert.equal(
    copy.lowNote(16, "16", "Thursday"),
    "16 answers left. At this pace they run out on Thursday.",
  );
  assert.equal(copy.lowNote(1, "1", ""), "1 answer left.");
  assert.equal(copy.whichPlan, "Which plan fits me?");
  assert.equal(copy.whichPlanMessage, "Which Elephant plan fits me?");

  assert.equal(copy.holdWord, "On hold");
  assert.equal(copy.monthTitle, "This month's answers are used");
  assert.equal(
    copy.monthText("100"),
    "All 100 are used. Your sources are safe and still searchable in Elephant.",
  );
  assert.equal(copy.dayTitle, "Today's answers are used");
  assert.match(
    copy.dayText("20"),
    /^All 20 for today are used\. They start again tomorrow/,
  );
  assert.match(copy.dayText(""), /start again tomorrow/);
  assert.equal(copy.storageTitle, "Your storage is full");
  assert.match(
    copy.storageText("50 MB"),
    /^All 50 MB are used.* Answers still work\.$/,
  );
  assert.equal(`${copy.questionLabel} · ${copy.kept}`, "Your question · kept");
  assert.equal(copy.resumesLabel, "Answers start again");
  assert.equal(copy.keepAsking, "Keep asking now");
  assert.equal(copy.planLine("1,000", "100 MB"), "1,000 answers · 100 MB");
  assert.equal(copy.fitsYou, "Fits you");
  assert.equal(copy.continueInElephant, "Continue in Elephant");
  assert.equal(copy.compare, "Compare all plans");
  assert.equal(copy.back, "Back");
  assert.equal(
    copy.noGuessing,
    "I won't answer from general knowledge in the meantime.",
  );

  assert.equal(copy.planChip("Free"), "Free plan");
  assert.equal(copy.fitTitle("310"), "About 310 answers a month");
  assert.equal(
    copy.fitText(12, "10", "12 MB"),
    "Going by your last 12 days: 10 a day. Your sources take 12 MB.",
  );
  assert.match(copy.fitText(1, "10", "12 MB"), /^Going by your last day: /);
  assert.equal(copy.includesLabel, "Your plan includes");
  assert.equal(copy.usedLabel, "Used this month");
  assert.equal(copy.yourPlan, "Your plan");
  assert.equal(copy.tooSmall, "too small");
  assert.equal(copy.choose("Starter"), "Choose Starter in Elephant");

  assert.equal(copy.againWord, "On again");
  assert.equal(copy.againTitle, "Answers are on again");
  assert.equal(
    copy.onPlanNow("Starter", "1,000"),
    "You're on Starter now: 1,000 answers a month.",
  );
  assert.equal(copy.quoted("Why?"), "“Why?”");
  assert.equal(copy.askItNow, "Ask it now");
});

/** Every sentence a copy can say, with plain values put in. */
function everyWord(copy) {
  return Object.entries(copy).flatMap(([key, value]) => {
    if (typeof value === "boolean") return [];
    if (typeof value === "string") return [[key, value]];
    // Each sentence both ways: one and many, with and without its optional part.
    return [
      [key, value(1, "1", "", "")],
      [key, value(3, "3", "Thursday", "7")],
      [key, value("Starter", "1,000", "100 MB", "7")],
    ];
  });
}

test("the words exist in the three languages, and English stands in for any other", () => {
  const en = planCopy("en-US");
  const es = planCopy("es_MX");
  const pt = planCopy("pt-BR");
  assert.equal(planCopy(undefined), en);
  assert.equal(planCopy("fr-FR"), en);
  assert.equal(planCopy("ES"), es);
  assert.notEqual(es, en);
  assert.notEqual(pt, es);
  for (const copy of [es, pt]) {
    assert.deepEqual(Object.keys(copy), Object.keys(en));
    for (const key of Object.keys(en)) {
      assert.equal(typeof copy[key], typeof en[key], key);
    }
  }
  for (const copy of [en, es, pt]) {
    for (const [key, said] of everyWord(copy)) {
      assert.equal(typeof said, "string", key);
      assert.ok(said.trim().length > 0, `${key} says nothing`);
      assert.doesNotMatch(said, /undefined|NaN|\[object/, key);
    }
  }
  assert.equal(es.holdWord, "En pausa");
  assert.equal(pt.holdWord, "Em pausa");
  assert.equal(es.continueInElephant, "Continuar en Elephant");
  assert.equal(pt.continueInElephant, "Continuar no Elephant");
  assert.equal(es.lowNote(1, "1", ""), "Queda 1 respuesta.");
  assert.equal(
    pt.lowNote(16, "16", "2 de jan."),
    "Restam 16 respostas. Neste ritmo, acabam em 2 de jan.",
  );
  // Portuguese says the day as a date: the sentence does not take a weekday.
  assert.deepEqual(
    [en.saysWeekdays, es.saysWeekdays, pt.saysWeekdays],
    [true, true, false],
  );
});

test("the knowledge and the sources are the person's own; the console is called Elephant", () => {
  for (const locale of ["en", "es", "pt"]) {
    for (const [key, said] of everyWord(planCopy(locale))) {
      // Never a team's, and never the company's name.
      assert.doesNotMatch(
        said,
        /\bteams?\b|equipo|equipe|workspace/i,
        `${locale} ${key}`,
      );
      assert.doesNotMatch(said, /calypso/i, `${locale} ${key}`);
    }
  }
  for (const answer of [usage(), LOW, MONTH, TODAY, FULL, ON_STARTER]) {
    const summary = planSummary(payloadOf(answer));
    assert.doesNotMatch(summary, /\bteams?\b|workspace|calypso/i);
  }
});

test("the one line to say: how it stands, the limit that holds, and the plan a pace fits", () => {
  const said = (answer) => planSummary(payloadOf(answer));
  assert.equal(
    said(usage()),
    "62 of 100 answers are used this month, and your sources take 12 of 50 MB. At about 150 answers a month, Starter is the plan that fits.",
  );
  assert.equal(
    said(usage({ fits: "free", per_month: 90 })),
    "62 of 100 answers are used this month, and your sources take 12 of 50 MB. At about 90 answers a month, the plan fits.",
  );
  assert.equal(
    said(usage({ used: 0, per_day: null, per_month: null, fits: null })),
    "0 of 100 answers are used this month, and your sources take 12 of 50 MB.",
  );
  assert.equal(
    said(MONTH),
    "Answers are on hold: all 100 answers in the Free plan are used this month. Your sources are safe. Answers start again on January 1, or at once on a bigger plan.",
  );
  assert.equal(
    said(TODAY),
    "Answers are on hold: all 20 answers for today are used. They start again at 00:00 UTC, or at once on a bigger plan.",
  );
  assert.equal(
    said(FULL),
    "The storage is full (50 of 50 MB), so nothing more can be added until a source is removed or the plan is bigger. Answers still work.",
  );
});

test("the model is told each fact by name, and a price only where one was sent", () => {
  const facts = planFacts(payloadOf(ON_STARTER, { question: "Why?" }));
  assert.deepEqual(facts, {
    summary: planSummary(payloadOf(ON_STARTER)),
    limit_reached: null,
    plan: "Starter",
    answers: { used: 100, allowed: 1000, left: 900, allowed_today: 200 },
    storage: { used: "12 MB", allowed: "100 MB" },
    renews_at: "2027-01-01T00:00:00.000Z",
    resumes_at: null,
    per_day: 10,
    per_month: 300,
    runs_out_at: null,
    fits: "Starter",
    plans: [
      { name: "Starter", answers: 1000, storage: "100 MB" },
      { name: "Pro", answers: 5000, storage: "1 GB" },
      { name: "Scale", answers: 25000, storage: "10 GB" },
    ],
    pack: { answers: 1000, price_usd: 10 },
    change_plan_at: CHOOSER,
  });
});

// --- the tools -----------------------------------------------------------------

const realFetch = globalThis.fetch;
let answers;
let calls;
beforeEach(() => {
  answers = { usage: usage(), buckets: BUCKET_LIST };
  calls = [];
  globalThis.fetch = async (url, init) => {
    const { pathname } = new URL(String(url));
    calls.push(`${init?.method ?? "GET"} ${pathname.replace("/v1", "")}`);
    const answer = pathname.endsWith("/knowledge/usage")
      ? answers.usage
      : pathname.endsWith("/knowledge/buckets")
        ? answers.buckets
        : answers.other;
    if (answer instanceof Response) return answer.clone();
    return Response.json(answer ?? { error: { code: "not_found" } }, {
      status: answer ? 200 : 404,
    });
  };
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const refusal = (code, details, status = 429) =>
  Response.json(
    { error: { code, message: "The API's own words.", details } },
    { status },
  );

/** A card with a page of its own, so these tests need no built page. */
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
const ON = { ELEPHANT_PLAN_CARDS: "on" };
const rollout = (env) => PlanCardRollout.fromEnv(env, card);

async function connect(planCards, preset = ToolPresetRegistry.elephant) {
  const server = createElephantMcpServer({
    preset,
    api: { apiKey: "sk-test", apiBaseUrl: "https://api.example.test/v1" },
    agents: {
      models: [{ id: "elephant-agent" }],
      defaultModel: "elephant-agent",
      fetchedAt: null,
      source: "api",
    },
    packageInfo: { name: "elephant-test", version: "0.0.0-test" },
    principal: "key:sk-…test",
    planCards,
  });
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: "plan-card-test", version: "0" });
  await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
  return client;
}
const call = (client, name, args = {}) =>
  client.callTool({ name, arguments: args });
const textOf = (result) => result.content.map((part) => part.text).join("");
const jsonOf = (result) => JSON.parse(textOf(result));

test("without the switch, every list and every answer is the one before the card", async () => {
  const before = await connect(undefined);
  const listed = await before.listTools();
  assert.deepEqual(
    listed.tools.map((tool) => tool.name),
    ToolPresetRegistry.elephant.toolNames(),
  );
  for (const env of [
    undefined,
    {},
    { ELEPHANT_PLAN_CARDS: "off" },
    { ELEPHANT_PLAN_CARDS: "yes" },
  ]) {
    const client = await connect(env && rollout(env));
    assert.deepEqual(await client.listTools(), listed);
    assert.equal(client.getInstructions(), before.getInstructions());
    assert.equal(client.getServerCapabilities().resources, undefined);
    await assert.rejects(call(client, "elephant-usage"), /not found/);
    // A plan limit reads as it always has: the sentence, then the note.
    answers.buckets = refusal("rag_quota_exceeded", {
      plan: "free",
      limit: 100,
      used: 100,
      resets_at: "2027-01-01T00:00:00Z",
      upgrade_url: BILLING,
    });
    const limited = await call(client, "elephant-list-buckets");
    assert.ok(textOf(limited).endsWith(`\n\n${PLAN_LIMIT_NOTE}`));
    assert.doesNotMatch(textOf(limited), /elephant-usage/);
    answers.buckets = BUCKET_LIST;
    await client.close();
  }
  await before.close();
});

test("switched on, two tools follow the others: one for the person's question, one for the card alone", async () => {
  const client = await connect(rollout(ON));
  const { tools } = await client.listTools();
  assert.deepEqual(
    tools.map((tool) => tool.name),
    [
      ...ToolPresetRegistry.elephant.toolNames(),
      "elephant-usage",
      "elephant-usage-watch",
    ],
  );
  const [usageTool, watch] = tools.slice(-2);
  assert.equal(usageTool._meta.ui.resourceUri, "ui://elephant/plan-test.html");
  assert.equal(usageTool._meta.ui.visibility, undefined);
  assert.ok(usageTool.description.endsWith(WITH_THE_PLAN_CARD));
  assert.deepEqual(Object.keys(usageTool.inputSchema.properties), [
    "question",
    "about",
  ]);
  assert.equal(
    usageTool.inputSchema.properties.question.description,
    "The question that could not be answered, when a plan limit stopped it. It is shown back to the user so they can ask it again with one press.",
  );
  // Kept from the model: the host calls it for the card.
  assert.deepEqual(watch._meta.ui.visibility, ["app"]);
  assert.equal(watch._meta.ui.resourceUri, "ui://elephant/plan-test.html");
  assert.deepEqual(watch.inputSchema.properties.was.enum, [
    "standing",
    "hold",
    "fit",
    "again",
  ]);
  assert.deepEqual(watch.inputSchema.properties.pressed.enum, [
    "continue",
    "choose",
    "compare",
    "which_plan",
    "ask_now",
    "open_knowledge",
  ]);
  for (const tool of [usageTool, watch]) {
    assert.deepEqual(
      [
        tool.annotations.readOnlyHint,
        tool.annotations.destructiveHint,
        tool.annotations.openWorldHint,
      ],
      [true, false, false],
    );
    // What a directory review reads says what the tools do, and sells
    // nothing: no price, no plan by name, none of the words of an offer.
    const words = [
      tool.title,
      tool.description,
      ...Object.values(tool.inputSchema.properties).map(
        (input) => input.description,
      ),
    ].join(" ");
    assert.doesNotMatch(words, /[$€]|\bfree\b|trial|upgrade|discount/i);
    assert.doesNotMatch(words, /\b(starter|pro|scale)\b/i);
  }
  // The card is published once, at its own address.
  const { resources } = await client.listResources();
  assert.deepEqual(
    resources.map((resource) => [resource.uri, resource.mimeType]),
    [["ui://elephant/plan-test.html", CARD_MIME_TYPE]],
  );
  await client.close();
});

test("the switch changes no word of the session instructions and no other tool's listing", async () => {
  const off = await connect(undefined);
  const on = await connect(rollout(ON));
  assert.equal(on.getInstructions(), off.getInstructions());
  const before = (await off.listTools()).tools;
  assert.deepEqual(
    (await on.listTools()).tools.slice(0, before.length),
    before,
  );
  await Promise.all([off.close(), on.close()]);
});

test("a caller who may not read is offered no plan tools", async () => {
  const client = await connect(rollout(ON), ToolPresetRegistry.elephantBuilder);
  assert.deepEqual(
    (await client.listTools()).tools.map((tool) => tool.name),
    ToolPresetRegistry.elephantBuilder.toolNames(),
  );
  await client.close();
});

test("asked how things stand, the tool answers each fact by name with the card's part beside it", async () => {
  const client = await connect(rollout(ON));
  const result = await call(client, "elephant-usage");
  assert.equal(result.isError, undefined);
  const payload = readPlanCardPayload(result);
  assert.deepEqual(jsonOf(result), planFacts(payload));
  assert.deepEqual(
    [payload.topic, payload.limit, payload.used, payload.question],
    ["standing", null, 62, null],
  );
  assert.deepEqual(payload.knowledge, {
    buckets: 2,
    sources: 20,
    rows: [
      { name: "Product docs", sources: 14 },
      { name: "Policies", sources: 6 },
    ],
  });
  assert.deepEqual([payload.link, payload.knowledgeLink], [CHOOSER, KNOWLEDGE]);
  assert.deepEqual(calls.sort(), [
    "GET /knowledge/buckets",
    "GET /knowledge/usage",
  ]);
  // Nothing of the API's answer rides along unnamed, and no bucket is named
  // to the model here: that is the listing tool's to do.
  assert.doesNotMatch(textOf(result), /plan_id|upgrade_url|Product docs/);
  await client.close();
});

test("asked which plan fits, or with a question a limit stopped, the card is told so", async () => {
  const client = await connect(rollout(ON));
  const fit = readPlanCardPayload(
    await call(client, "elephant-usage", { about: "plan" }),
  );
  assert.equal(fit.topic, "plan");
  answers.usage = MONTH;
  const held = await call(client, "elephant-usage", {
    question: "What does the refund policy say?",
  });
  const payload = readPlanCardPayload(held);
  assert.deepEqual(
    [payload.limit, payload.question],
    ["month", "What does the refund policy say?"],
  );
  // It keeps answering at the limit, and the words do not repeat the question.
  assert.equal(held.isError, undefined);
  assert.equal(jsonOf(held).limit_reached, "month");
  assert.doesNotMatch(textOf(held), /refund policy/);
  const refused = await call(client, "elephant-usage", { about: "prices" });
  assert.equal(refused.isError, true);
  await client.close();
});

test("buckets that cannot be read cost the card its rows, never the answer", async () => {
  const client = await connect(rollout(ON));
  answers.buckets = Response.json(
    { error: { code: "internal_error" } },
    { status: 500 },
  );
  const result = await call(client, "elephant-usage");
  assert.equal(result.isError, undefined);
  assert.equal(readPlanCardPayload(result).knowledge, null);
  assert.equal(jsonOf(result).answers.used, 62);
  await client.close();
});

test("the link out is the console's own, whatever the API states", async () => {
  const client = await connect(rollout(ON));
  for (const stated of [
    "https://evil.test/billing",
    "http://elephant.calypso.so/x",
    undefined,
  ]) {
    answers.usage = usage({ upgrade_url: stated });
    const payload = readPlanCardPayload(await call(client, "elephant-usage"));
    assert.equal(payload.link, CHOOSER);
  }
  await client.close();
});

test("a plan that cannot be read is a failure said plainly, with no card", async () => {
  const client = await connect(rollout(ON));
  answers.usage = Response.json(
    {
      error: {
        code: "usage_not_tracked",
        message: "This workspace has no Elephant plan to report on.",
      },
    },
    { status: 404 },
  );
  for (const name of ["elephant-usage", "elephant-usage-watch"]) {
    const result = await call(client, name);
    assert.equal(result.isError, true);
    assert.match(textOf(result), /^Error: Could not read the plan\./);
    assert.equal(result._meta, undefined);
  }
  // An API that does not know this read yet answers something else entirely.
  answers.usage = { ok: true };
  const odd = await call(client, "elephant-usage");
  assert.equal(odd.isError, true);
  await client.close();
});

test("the card's own look reads the plan alone and says only whether a limit holds", async () => {
  const client = await connect(rollout(ON));
  answers.usage = MONTH;
  const held = await call(client, "elephant-usage-watch", { was: "hold" });
  assert.deepEqual(jsonOf(held), { limit_reached: "month" });
  assert.equal(readPlanCardPayload(held).limit, "month");
  answers.usage = ON_STARTER;
  const lifted = await call(client, "elephant-usage-watch", { was: "hold" });
  assert.deepEqual(jsonOf(lifted), { limit_reached: null });
  const payload = readPlanCardPayload(lifted);
  assert.deepEqual(
    [payload.plan, payload.allowed, payload.knowledge],
    ["Starter", 1000, null],
  );
  // The buckets are not read again every few seconds.
  assert.deepEqual(calls, ["GET /knowledge/usage", "GET /knowledge/usage"]);
  await client.close();
});

// --- a limit's text ------------------------------------------------------------

const FREE_MONTH = {
  plan: "free",
  limit: 100,
  used: 100,
  resets_at: "2027-01-01T00:00:00Z",
  upgrade_url: BILLING,
};

test("switched on, a plan limit's text ends by pointing the assistant at the usage tool", async () => {
  const client = await connect(rollout(ON));
  // A search is a question of the user's: the card keeps it to ask again.
  answers.other = refusal("rag_quota_exceeded", FREE_MONTH);
  const search = textOf(
    await call(client, "elephant-search", { query: "refunds" }),
  );
  const [sentence, note, ...rest] = search.split("\n\n");
  assert.match(
    sentence,
    /^Elephant can't answer right now: .* upgrade here: https:\/\/elephant\.calypso\.so\/project\/billing\?manage=plans$/,
  );
  assert.equal(note, `${PLAN_LIMIT_NOTE}\n${PlanStanding.afterALimit(true)}`);
  assert.deepEqual(rest, []);
  assert.equal(
    PlanStanding.afterALimit(true),
    "Then call elephant-usage, passing the user's question as `question`, to show them where they stand.",
  );
  // A listing is not a question: there is none to keep.
  answers.buckets = refusal("rag_daily_burst_exceeded", {
    ...FREE_MONTH,
    limit: 20,
  });
  const listing = textOf(await call(client, "elephant-list-buckets"));
  assert.ok(
    listing.endsWith(`${PLAN_LIMIT_NOTE}\n${PlanStanding.afterALimit(false)}`),
  );
  assert.equal(
    PlanStanding.afterALimit(false),
    "Then call elephant-usage to show the user where they stand.",
  );
  await client.close();
});

test("any other failure says nothing of the usage tool, switched on or not", async () => {
  const client = await connect(rollout(ON));
  answers.buckets = Response.json(
    { error: { code: "internal_error", message: "Boom." } },
    { status: 500 },
  );
  const failed = textOf(await call(client, "elephant-list-buckets"));
  assert.match(failed, /^Error: Listing the buckets failed\./);
  assert.doesNotMatch(failed, /elephant-usage/);
  // A refusal that names neither the plan nor the way out is the older
  // kind, and reads as it always has.
  answers.buckets = refusal("rag_quota_exceeded", { capBytes: 1 });
  const older = textOf(await call(client, "elephant-list-buckets"));
  assert.doesNotMatch(older, /elephant-usage|For the assistant/);
  await client.close();
});
