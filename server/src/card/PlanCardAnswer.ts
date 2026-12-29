import type { KnowledgeBucketList } from "../calypso/bucketList.js";
import { isActiveBucket } from "../calypso/KnowledgeInventory.js";
import { CardNumbers } from "./CardNumbers.js";
import { answersLeft } from "./PlanCardFace.js";
import {
  BUCKET_ROWS,
  type KnownKnowledge,
  type OfferedPack,
  type OfferedPlan,
  PLAN_LIMITS,
  type PlanCardPayload,
  type PlanLimit,
  type PlanTopic,
  QUESTION_MAX,
} from "./PlanCardPayload.js";

/**
 * The card's part of the plan, made from what the API answered. Pure: the
 * answers and a clock in; the payload, the one line to say and the facts
 * for the model out.
 *
 * The API counts and decides: how many answers are used, which limit is
 * reached, the pace and the plan it fits. Nothing here works any of that out
 * again; it only turns the answer into what the card and the model are
 * handed.
 */

function record(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function count(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : 0;
}

function countOrNull(value: unknown): number | null {
  return typeof value === "number" && value > 0 ? Math.floor(value) : null;
}

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** An ISO moment as milliseconds, or null when it is not one. */
function moment(value: unknown): number | null {
  const ms = typeof value === "string" ? Date.parse(value) : Number.NaN;
  return Number.isFinite(ms) && ms > 0 ? ms : null;
}

function limit(value: unknown): PlanLimit | null {
  return PLAN_LIMITS.find((known) => known === value) ?? null;
}

function offeredPlan(value: unknown): OfferedPlan | null {
  const plan = record(value);
  const id = text(plan.plan_id);
  const name = text(plan.name);
  if (!id || !name || !count(plan.answers)) return null;
  return {
    id,
    name,
    answers: count(plan.answers),
    storageBytes: count(plan.storage_bytes),
    // A price is shown only when the API sent one: none is ever made up here.
    priceUsd:
      typeof plan.price_usd === "number" && plan.price_usd >= 0
        ? plan.price_usd
        : null,
  };
}

function offeredPack(value: unknown): OfferedPack | null {
  const pack = record(value);
  if (!count(pack.answers) || typeof pack.price_usd !== "number") return null;
  return { answers: count(pack.answers), priceUsd: pack.price_usd };
}

/** The question a limit stopped, as the card is handed it: one line, not too long. */
function keptQuestion(question: string | undefined): string | null {
  const said = (question ?? "").replace(/\s+/g, " ").trim();
  if (!said) return null;
  return said.length > QUESTION_MAX
    ? `${said.slice(0, QUESTION_MAX - 1)}…`
    : said;
}

/** What the person has saved, from the bucket list: the totals and the first few names. */
export function knownKnowledge(list: KnowledgeBucketList): KnownKnowledge {
  const rows = list.buckets
    .filter((bucket) => isActiveBucket(bucket.status))
    .map((bucket) => ({
      name: bucket.name?.trim() || bucket.slug || bucket.id,
      sources:
        bucket.memberCount ??
        bucket.filesCount ??
        new Set([...bucket.knowledgeIds, ...bucket.fileIds]).size,
    }));
  return {
    buckets: rows.length,
    sources: rows.reduce((total, row) => total + row.sources, 0),
    rows: rows.slice(0, BUCKET_ROWS),
  };
}

/** What a person asked, and what rides with the API's answer to the card. */
export type PlanAsk = {
  readonly topic: PlanTopic;
  readonly question?: string;
  /** Where the plan is chosen, and where the knowledge is, in Elephant. */
  readonly link: string;
  readonly knowledgeLink: string;
  readonly knowledge: KnownKnowledge | null;
};

/**
 * The standing for the card, from the API's usage answer. None when the
 * answer carries no month to draw: an API that does not know this read yet.
 */
export function planCardPayload(
  answer: unknown,
  ask: PlanAsk,
  nowMs: number,
): PlanCardPayload | undefined {
  const usage = record(answer);
  const started = moment(usage.period_started_at);
  const renews = moment(usage.renews_at);
  if (!started || !renews || !count(usage.allowed)) return undefined;
  return {
    v: 1,
    serverNowMs: nowMs,
    link: ask.link,
    knowledgeLink: ask.knowledgeLink,
    topic: ask.topic,
    limit: limit(usage.limit_reached),
    resumesAtMs: moment(usage.resumes_at),
    planId: text(usage.plan_id),
    plan: text(usage.plan),
    used: count(usage.used),
    allowed: count(usage.allowed),
    allowedToday: countOrNull(usage.allowed_today),
    storageUsedBytes: count(usage.used_bytes),
    storageAllowedBytes: countOrNull(usage.allowed_bytes),
    periodStartedAtMs: started,
    renewsAtMs: renews,
    perDay: countOrNull(usage.per_day),
    perMonth: countOrNull(usage.per_month),
    runsOutAtMs: moment(usage.runs_out_at),
    fits: text(usage.fits) || null,
    plans: (Array.isArray(usage.plans) ? usage.plans : [])
      .map(offeredPlan)
      .filter((plan): plan is OfferedPlan => plan !== null),
    pack: offeredPack(usage.pack),
    question: keptQuestion(ask.question),
    knowledge: ask.knowledge,
  };
}

const numbers = new CardNumbers("en-US");
const many = (value: number) => numbers.count(value);

/** "March 4", in UTC: the model words the day for the person's own zone. */
function day(ms: number): string {
  return new Date(ms).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
}

function storageSaid(payload: PlanCardPayload): string {
  const { storageUsedBytes: used, storageAllowedBytes: allowed } = payload;
  return allowed === null
    ? numbers.size(used)
    : numbers.sizeOf(used, allowed, (a, b) => `${a} of ${b}`);
}

/** The plan the pace fits, by name: the person's own, or one on offer. */
function fittingPlan(payload: PlanCardPayload): string | null {
  if (!payload.fits) return null;
  if (payload.fits === payload.planId) return payload.plan || null;
  return payload.plans.find((plan) => plan.id === payload.fits)?.name ?? null;
}

/**
 * The one line to say with the card: where the plan stands, and nothing the
 * card shows row by row.
 */
export function planSummary(payload: PlanCardPayload): string {
  const { used, allowed, perMonth } = payload;
  const plan = payload.plan ? `the ${payload.plan} plan` : "the plan";
  if (payload.limit === "month") {
    const again = payload.resumesAtMs
      ? ` Answers start again on ${day(payload.resumesAtMs)}, or at once on a bigger plan.`
      : "";
    return `Answers are on hold: all ${many(allowed)} answers in ${plan} are used this month. Your sources are safe.${again}`;
  }
  if (payload.limit === "day") {
    const cap = payload.allowedToday
      ? `all ${many(payload.allowedToday)} answers for today are used`
      : "today's answers are used";
    return `Answers are on hold: ${cap}. They start again at 00:00 UTC, or at once on a bigger plan.`;
  }
  if (payload.limit === "storage") {
    return `The storage is full (${storageSaid(payload)}), so nothing more can be added until a source is removed or the plan is bigger. Answers still work.`;
  }
  const stands = `${many(used)} of ${many(allowed)} answers are used this month, and your sources take ${storageSaid(payload)}.`;
  const fitting = fittingPlan(payload);
  if (!perMonth || !fitting) return stands;
  const pace = `At about ${many(perMonth)} answers a month`;
  return payload.fits === payload.planId
    ? `${stands} ${pace}, the plan fits.`
    : `${stands} ${pace}, ${fitting} is the plan that fits.`;
}

const iso = (ms: number | null) =>
  ms === null ? null : new Date(ms).toISOString();

/**
 * What the model is told: the one line to say, then each fact by name. It
 * answers in full without the card, and carries nothing the API sent that is
 * not named here.
 */
export function planFacts(payload: PlanCardPayload): Record<string, unknown> {
  return {
    summary: planSummary(payload),
    limit_reached: payload.limit,
    plan: payload.plan || null,
    answers: {
      used: payload.used,
      allowed: payload.allowed,
      left: answersLeft(payload),
      allowed_today: payload.allowedToday,
    },
    storage: {
      used: numbers.size(payload.storageUsedBytes),
      allowed:
        payload.storageAllowedBytes === null
          ? null
          : numbers.size(payload.storageAllowedBytes),
    },
    renews_at: iso(payload.renewsAtMs),
    resumes_at: iso(payload.resumesAtMs),
    per_day: payload.perDay,
    per_month: payload.perMonth,
    runs_out_at: iso(payload.runsOutAtMs),
    fits: fittingPlan(payload),
    plans: payload.plans.map((plan) => ({
      name: plan.name,
      answers: plan.answers,
      storage: numbers.size(plan.storageBytes),
      ...(plan.priceUsd === null ? {} : { price_usd: plan.priceUsd }),
    })),
    pack: payload.pack
      ? { answers: payload.pack.answers, price_usd: payload.pack.priceUsd }
      : null,
    change_plan_at: payload.link,
  };
}
